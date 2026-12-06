import json
from collections.abc import Callable
from time import perf_counter
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..core.config import RuntimeSettings
from ..core.database import Database
from ..core.errors import AppError
from ..models import Conversation, Message
from ..schemas import ChatRequest, ChatResult, Citation, EvidenceCoverage, SearchResult, Timings
from .answer_requirements import requested_facts
from .citations import FOLLOWUP, INSUFFICIENT, evidence_options, verify_selection
from .ollama import SYSTEM_PROMPT, Ollama
from .retrieval import Retrieval, elapsed, record_query


def get_conversation(session: Session, conversation_id: UUID, *, lock: bool = False) -> Conversation:
    conversation = session.get(Conversation, conversation_id, with_for_update=lock)
    if conversation is None:
        raise AppError(404, "conversation_not_found", "Conversation not found")
    return conversation


async def generate_from_evidence(
    ollama: Ollama, query: str, result: SearchResult, runtime: RuntimeSettings,
    history: list[dict[str, str]], topic: str = "", on_status: Callable[[str], None] | None = None,
) -> tuple[str, list[Citation], EvidenceCoverage]:
    timings = result.timings
    # Bound prompt bytes conservatively and reserve room for output and chat-template overhead.
    budget = runtime.context_window - runtime.generation_tokens - len(SYSTEM_PROMPT.encode()) - 320
    data = {"question": query, "history": [], "excerpts": []}
    budget -= len(json.dumps(data, ensure_ascii=False).encode())
    history_budget = max(0, budget // 4)
    for message in reversed(history):
        message = {"role": message["role"], "content": message["content"][:250]}
        cost = len(json.dumps(message, ensure_ascii=False).encode()) + 2
        if cost <= history_budget:
            data["history"].insert(0, message)
            history_budget -= cost
            budget -= cost
    requirements = requested_facts(query)
    options = evidence_options(query, topic, result.results, budget, requirements=requirements)
    if options:
        data["excerpts"] = [{"id": number, "excerpt": evidence.excerpt} for number, evidence in options.items()]
        if on_status:
            on_status("generating")
        generation_started = perf_counter()
        try:
            raw = await ollama.select_evidence(runtime, data)
        finally:
            timings.generation_ms = elapsed(generation_started)
        answer, citations, coverage = verify_selection(raw, options, requirements=requirements)
    else:
        answer, citations = INSUFFICIENT, []
        coverage = EvidenceCoverage(status="insufficient")
    return answer, citations, coverage


class Chat:
    def __init__(self, db: Database, retrieval: Retrieval, ollama: Ollama):
        self.db = db
        self.retrieval = retrieval
        self.ollama = ollama

    def _history(self, conversation_id: UUID | None, count: int) -> list[dict[str, str]]:
        if conversation_id is None:
            return []
        with self.db.sessions() as session:
            get_conversation(session, conversation_id)
            rows = session.scalars(select(Message).where(Message.conversation_id == conversation_id)
                .order_by(Message.position.desc()).limit(count * 2))
            return [{"role": row.role, "content": row.content} for row in reversed(list(rows))]

    def _save(
        self, request: ChatRequest, answer: str, citations: list[Citation], coverage: EvidenceCoverage,
        result: SearchResult,
    ) -> ChatResult:
        with self.db.sessions.begin() as session:
            if request.conversation_id:
                conversation = get_conversation(session, request.conversation_id, lock=True)
            else:
                conversation = Conversation(title=request.query[:160])
                session.add(conversation)
                session.flush()
            last = session.scalar(select(func.max(Message.position))
                .where(Message.conversation_id == conversation.id)) or 0
            user = Message(conversation_id=conversation.id, position=last + 1, role="user", content=request.query)
            assistant = Message(
                conversation_id=conversation.id, position=last + 2, role="assistant", content=answer,
                citations=[citation.model_dump(mode="json") for citation in citations],
                coverage=coverage.model_dump(mode="json"),
            )
            conversation.updated_at = func.now()
            session.add_all([user, assistant])
            query_id = record_query(
                session, request, request.mode, "chat", coverage.status,
                result.timings, len(result.results), conversation.id,
            )
            return ChatResult(
                conversation_id=conversation.id, message_id=assistant.id, query_id=query_id,
                answer=answer, citations=citations, coverage=coverage, timings=result.timings,
            )

    def _save_failure(self, request: ChatRequest, error: AppError, timings: Timings, count: int) -> None:
        with self.db.sessions.begin() as session:
            conversation = session.get(Conversation, request.conversation_id, with_for_update=True) if request.conversation_id else None
            record_query(
                session, request, request.mode, "chat", error.body["code"], timings, count,
                conversation.id if conversation else None,
            )

    async def answer(
        self, request: ChatRequest, runtime: RuntimeSettings, on_status: Callable[[str], None] | None = None,
    ) -> ChatResult:
        history = await run_in_threadpool(self._history, request.conversation_id, runtime.history_turns)
        topic = ""
        if FOLLOWUP.search(request.query):
            topic = next((row["content"] for row in reversed(history) if row["role"] == "user"), "")
        retrieval_query = request.query
        if topic:
            retrieval_query = f"{retrieval_query} {topic}"[:1000]
        search = request.model_copy(update={"query": retrieval_query})
        started = perf_counter()
        timings = Timings()
        result_count = 0
        try:
            result = await run_in_threadpool(self.retrieval.search, search, request.mode, runtime)
            timings = result.timings
            result_count = len(result.results)
            answer, citations, coverage = await generate_from_evidence(
                self.ollama, request.query, result, runtime, history, topic, on_status,
            )
        except AppError as error:
            if timings.retrieval_ms is None:
                timings.retrieval_ms = elapsed(started)
            await run_in_threadpool(self._save_failure, request, error, timings, result_count)
            raise
        return await run_in_threadpool(self._save, request, answer, citations, coverage, result)
