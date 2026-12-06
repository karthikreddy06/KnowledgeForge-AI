from time import perf_counter

from fastapi import APIRouter

from ..core.errors import AppError
from ..schemas import Mode, SearchRequest, SearchResult, Timings
from ..services.retrieval import elapsed, record_query
from .dependencies import Backend

router = APIRouter(prefix="/search", tags=["Retrieval"])


@router.post("/{mode}", response_model=SearchResult)
def search(mode: Mode, request: SearchRequest, backend: Backend):
    """Retrieve sources using semantic similarity, BM25 keyword matching or hybrid RRF."""
    started = perf_counter()
    try:
        result = backend.retrieval.search(request, mode, backend.runtime())
    except AppError as error:
        with backend.db.sessions.begin() as session:
            record_query(session, request, mode, "search", error.body["code"], Timings(retrieval_ms=elapsed(started)))
        raise
    with backend.db.sessions.begin() as session:
        result.query_id = record_query(
            session, request, mode, "search", "completed", result.timings, len(result.results)
        )
    return result
