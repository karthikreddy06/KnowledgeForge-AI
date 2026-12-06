import asyncio
import json
import logging
from contextlib import suppress
from uuid import UUID

from fastapi import APIRouter, Query, Response
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool
from starlette.responses import StreamingResponse

from ..core.errors import AppError, ServiceUnavailable
from ..models import Conversation, Message
from ..schemas import ChatRequest, ChatResult, Citation, ConversationInfo, ConversationInput, MessageInfo
from ..services.chat import get_conversation
from .dependencies import Backend

router = APIRouter(tags=["Chat and conversations"])
logger = logging.getLogger(__name__)


@router.post("/chat", response_model=ChatResult)
async def chat(request: ChatRequest, backend: Backend):
    """Retrieve evidence and return an extractive answer with verified citations."""
    runtime = await run_in_threadpool(backend.runtime)
    return await backend.chat.answer(request, runtime)


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/chat/stream", response_class=StreamingResponse, responses={
    200: {"content": {"text/event-stream": {}}, "description": "SSE status, verified delta, result or error events"},
})
async def stream_chat(request: ChatRequest, backend: Backend):
    """Stream status updates, then verified answer segments and the persisted result."""
    runtime = await run_in_threadpool(backend.runtime)

    async def events():
        queue = asyncio.Queue()
        task = asyncio.create_task(backend.chat.answer(request, runtime, queue.put_nowait))
        task.add_done_callback(lambda _: queue.put_nowait(None))
        try:
            yield sse("status", {"stage": "retrieving"})
            while True:
                try:
                    stage = await asyncio.wait_for(queue.get(), timeout=10)
                except TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                if stage is None:
                    break
                yield sse("status", {"stage": stage})
            result = task.result()
            for index, line in enumerate(result.answer.splitlines()):
                yield sse("delta", {"text": ("\n" if index else "") + line})
            yield sse("result", result.model_dump(mode="json"))
        except AppError as error:
            yield sse("error", {"status": error.status, **error.body})
        except SQLAlchemyError:
            logger.exception("Database error during streaming chat")
            error = ServiceUnavailable("PostgreSQL")
            yield sse("error", {"status": error.status, **error.body})
        except Exception:
            logger.exception("Unexpected streaming chat failure")
            yield sse("error", {"status": 500, "code": "internal_error", "detail": "Unable to finish chat"})
        finally:
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task

    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/conversations", response_model=ConversationInfo, status_code=201)
def create_conversation(request: ConversationInput, backend: Backend):
    with backend.db.sessions.begin() as session:
        conversation = Conversation(title=request.title)
        session.add(conversation)
        session.flush()
    return conversation


@router.get("/conversations", response_model=list[ConversationInfo])
def list_conversations(backend: Backend, limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    with backend.db.sessions() as session:
        return list(session.scalars(select(Conversation)
            .order_by(Conversation.updated_at.desc(), Conversation.id).limit(limit).offset(offset)))


@router.get("/conversations/{conversation_id}", response_model=ConversationInfo)
def conversation_details(conversation_id: UUID, backend: Backend):
    with backend.db.sessions() as session:
        return get_conversation(session, conversation_id)


@router.patch("/conversations/{conversation_id}", response_model=ConversationInfo)
def rename_conversation(conversation_id: UUID, request: ConversationInput, backend: Backend):
    with backend.db.sessions.begin() as session:
        conversation = get_conversation(session, conversation_id, lock=True)
        conversation.title = request.title
        session.flush()
    return conversation


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: UUID, backend: Backend):
    with backend.db.sessions.begin() as session:
        session.delete(get_conversation(session, conversation_id, lock=True))
    return Response(status_code=204)


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageInfo])
def list_messages(
    conversation_id: UUID, backend: Backend, limit: int = Query(100, ge=1, le=200), offset: int = Query(0, ge=0),
):
    with backend.db.sessions() as session:
        get_conversation(session, conversation_id)
        return list(session.scalars(select(Message).where(Message.conversation_id == conversation_id)
            .order_by(Message.position).limit(limit).offset(offset)))


@router.get("/conversations/{conversation_id}/messages/{message_id}/citations", response_model=list[Citation])
def message_citations(conversation_id: UUID, message_id: UUID, backend: Backend):
    """Read the original evidence snapshots for a generated message."""
    with backend.db.sessions() as session:
        message = session.scalar(select(Message).where(
            Message.id == message_id, Message.conversation_id == conversation_id
        ))
        if message is None:
            raise AppError(404, "message_not_found", "Message not found")
        return message.citations
