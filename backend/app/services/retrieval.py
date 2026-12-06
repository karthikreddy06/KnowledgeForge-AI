import re
from collections import defaultdict
from collections.abc import Iterable
from threading import Lock
from time import perf_counter
from uuid import UUID

from rank_bm25 import BM25Plus
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import RuntimeSettings
from ..core.database import Database, lock_corpus
from ..models import Chunk, Document, QueryRecord, State
from ..schemas import ChunkInfo, Mode, SearchHit, SearchRequest, SearchResult, Timings
from .ml import LocalModels
from .vectors import VectorStore

TOKEN = re.compile(r"[^\W_]+(?:[-_./][^\W_]+)*", re.UNICODE)
STOP_WORDS = frozenset("""
a an about and are as at be been being but by can could did do does for from had has have
he her his how i in into is it its may me might my of on or our please s should she so some
than that the their them then there these they this those to us was we were what when
where which who why will with would you your
""".split())


def terms(text: str) -> list[str]:
    return list(dict.fromkeys(word for word in TOKEN.findall(text.casefold()) if word not in STOP_WORDS))


def elapsed(started: float) -> float:
    return round((perf_counter() - started) * 1000, 2)


class KeywordIndex:
    def __init__(self):
        self._revision = -1
        self._ids: list[tuple[UUID, UUID]] = []
        self._postings: dict[str, list[int]] = {}
        self._model = None
        self._lock = Lock()

    def _rebuild(self, session: Session, revision: int) -> None:
        corpus = []
        ids = []
        postings = defaultdict(list)
        rows = session.execute(
            select(Chunk.id, Chunk.document_id, Chunk.text).order_by(Chunk.id)
            .execution_options(yield_per=500)
        )
        for chunk_id, document_id, passage in rows:
            tokens = TOKEN.findall(passage.casefold())
            if tokens:
                for token in set(tokens):
                    postings[token].append(len(ids))
                ids.append((chunk_id, document_id))
                corpus.append(tokens)
        # Use BM25 term-frequency normalization with a positive IDF for small corpora.
        self._model = BM25Plus(corpus, delta=0) if corpus else None
        self._ids, self._postings, self._revision = ids, postings, revision

    def search(
        self, session: Session, revision: int, query: str, document_ids: set[UUID] | None, limit: int,
    ) -> list[tuple[UUID, float]]:
        tokens = terms(query)
        if not tokens:
            return []
        with self._lock:
            if revision != self._revision:
                self._rebuild(session, revision)
            candidates = {index for word in tokens for index in self._postings.get(word, ())}
            if document_ids is not None:
                candidates = {index for index in candidates if self._ids[index][1] in document_ids}
            if not candidates:
                return []
            indices = sorted(candidates)
            scores = self._model.get_batch_scores(tokens, indices)
            ranked = sorted(zip(indices, scores, strict=True), key=lambda item: (-item[1], item[0]))
            return [(self._ids[index][0], score) for index, score in ranked[:limit]]


def reciprocal_rank_fusion(
    ranked_lists: Iterable[tuple[Iterable[UUID], float]], k: int,
) -> list[tuple[UUID, float]]:
    ranking: dict[UUID, float] = defaultdict(float)
    for ids, weight in ranked_lists:
        for rank, chunk_id in enumerate(dict.fromkeys(ids), 1):
            ranking[chunk_id] += weight / (k + rank)
    return sorted(ranking.items(), key=lambda item: (-item[1], item[0]))


class Retrieval:
    def __init__(self, db: Database, models: LocalModels, vectors: VectorStore):
        self.db = db
        self.models = models
        self.vectors = vectors
        self.keywords = KeywordIndex()

    def search(self, request: SearchRequest, mode: Mode, runtime: RuntimeSettings) -> SearchResult:
        started = perf_counter()
        timings = Timings()
        top_k = request.top_k or runtime.top_k
        use_reranker = request.rerank if request.rerank is not None else runtime.rerank_enabled
        limit = max(top_k, runtime.retrieval_candidates, runtime.rerank_candidates if use_reranker else 0)
        semantic, keyword, fused = {}, {}, {}
        with self.db.sessions.begin() as session:
            lock_corpus(session, shared=True, namespace=self.db.corpus_namespace)
            if mode in {"semantic", "hybrid"}:
                phase = perf_counter()
                query = select(Document.active_generation).where(Document.active_generation.is_not(None))
                if request.document_ids is not None:
                    query = query.where(Document.id.in_(request.document_ids))
                generations = list(session.scalars(query))
                if generations:
                    vector = self.models.embed([request.query])[0]
                    semantic = dict(self.vectors.search(vector, generations, limit, runtime.semantic_min_score))
                timings.semantic_ms = elapsed(phase)
            if mode in {"keyword", "hybrid"}:
                phase = perf_counter()
                revision = session.get(State, 1).corpus_revision
                document_ids = set(request.document_ids) if request.document_ids is not None else None
                keyword = dict(self.keywords.search(session, revision, request.query, document_ids, limit))
                timings.keyword_ms = elapsed(phase)
            if mode == "hybrid":
                phase = perf_counter()
                fused = dict(reciprocal_rank_fusion([
                    (semantic, runtime.semantic_weight), (keyword, runtime.keyword_weight)
                ], runtime.rrf_k))
                timings.fusion_ms = elapsed(phase)
            ranked = list(fused if mode == "hybrid" else semantic if mode == "semantic" else keyword)
            ranked = ranked[:limit]
            rows = session.execute(
                select(Chunk, Document.filename).join(Document).where(Chunk.id.in_(ranked))
            ) if ranked else []
            hits = {
                chunk.id: SearchHit(
                    chunk=ChunkInfo.model_validate(chunk), filename=filename,
                    semantic_score=semantic.get(chunk.id), keyword_score=keyword.get(chunk.id),
                    rrf_score=fused.get(chunk.id),
                )
                for chunk, filename in rows
            }
        results = [hits[chunk_id] for chunk_id in ranked if chunk_id in hits]
        if use_reranker and results:
            phase = perf_counter()
            candidates = results[:runtime.rerank_candidates]
            scores = self.models.rerank(request.query, [hit.chunk.text for hit in candidates])
            for hit, score in zip(candidates, scores, strict=True):
                hit.rerank_score = score
            results = sorted(candidates, key=lambda hit: -hit.rerank_score) + results[len(candidates):]
            timings.rerank_ms = elapsed(phase)
        timings.retrieval_ms = elapsed(started)
        return SearchResult(mode=mode, results=results[:top_k], timings=timings)


def record_query(
    session: Session, request: SearchRequest, mode: Mode, operation: str, outcome: str,
    timings: Timings, result_count: int = 0, conversation_id: UUID | None = None,
) -> UUID:
    record = QueryRecord(
        query=request.query, operation=operation, mode=mode, outcome=outcome, result_count=result_count,
        conversation_id=conversation_id, **timings.model_dump(),
    )
    session.add(record)
    session.flush()
    return record.id
