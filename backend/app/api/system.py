import asyncio
import logging
from datetime import UTC, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import ConfigDict, ValidationError, create_model
from sqlalchemy import Date, cast, func, select
from starlette.concurrency import run_in_threadpool

from ..core.config import RuntimeSettings
from ..core.errors import AppError
from ..core.services import Services
from ..models import Chunk, Conversation, Document, Message, QueryRecord, State
from ..schemas import DailyQueryCount, Health, QueryActivity, Statistics, Timings
from .dependencies import Backend, app_services

router = APIRouter(tags=["System"])
logger = logging.getLogger(__name__)

RuntimePatch = create_model(
    "RuntimeSettingsPatch", __config__=ConfigDict(extra="forbid"),
    **{name: (field.annotation, None) for name, field in RuntimeSettings.model_fields.items()},
)


@router.get("/health", response_model=Health, responses={503: {"model": Health}})
async def health(response: Response, backend: Annotated[Services, Depends(app_services)]):
    """Check PostgreSQL, Qdrant and the configured local Ollama model."""
    async def check_ollama():
        try:
            runtime = await run_in_threadpool(backend.runtime_after_initialization)
        except Exception:
            runtime = backend.settings
        await backend.ollama.ping(runtime.ollama_model)

    checks = await asyncio.gather(
        run_in_threadpool(backend.db.ping), run_in_threadpool(backend.vectors.ping), check_ollama(),
        return_exceptions=True,
    )
    services = {key: "down" if isinstance(result, BaseException) else "up" for key, result in
                zip(("postgres", "qdrant", "ollama"), checks, strict=True)}
    for key, result in zip(services, checks, strict=True):
        if isinstance(result, Exception):
            logger.warning("%s health check failed (%s)", key, type(result).__name__)
    healthy = all(status == "up" for status in services.values())
    if not healthy:
        response.status_code = 503
    return Health(status="healthy" if healthy else "degraded", services=services)


@router.get("/settings", response_model=RuntimeSettings)
def get_settings(backend: Backend):
    """Read effective non-secret retrieval, ingestion and generation settings."""
    return backend.runtime()


@router.patch("/settings", response_model=RuntimeSettings)
def update_settings(request: RuntimePatch, backend: Backend):
    """Persist supplied overrides. New chunk settings apply on upload or reindex."""
    changes = request.model_dump(exclude_unset=True)
    with backend.db.sessions.begin() as session:
        state = session.get(State, 1, with_for_update=True)
        updated = {**state.overrides, **changes}
        try:
            settings = RuntimeSettings.model_validate({**backend.settings.runtime_defaults(), **updated})
        except ValidationError as exc:
            errors = [{"field": ".".join(map(str, err["loc"])), "message": err["msg"]} for err in exc.errors()]
            raise AppError(422, "invalid_settings", "Invalid settings", errors=errors) from exc
        state.overrides = {key: getattr(settings, key) for key in updated}
    return settings


@router.get("/stats", response_model=Statistics)
def statistics(backend: Backend):
    """Report storage totals, query outcomes and measured mean phase latencies."""
    with backend.db.sessions() as session:
        documents = dict(session.execute(select(Document.status, func.count()).group_by(Document.status)).all())
        outcomes = dict(session.execute(select(QueryRecord.outcome, func.count()).group_by(QueryRecord.outcome)).all())
        timing_fields = list(Timings.model_fields)
        averages = session.execute(select(*[func.avg(getattr(QueryRecord, name)) for name in timing_fields])).one()
        return Statistics(
            documents={status: documents.get(status, 0) for status in ("processing", "ready", "failed")},
            chunks=session.scalar(select(func.count()).select_from(Chunk)),
            conversations=session.scalar(select(func.count()).select_from(Conversation)),
            messages=session.scalar(select(func.count()).select_from(Message)),
            queries=sum(outcomes.values()), query_outcomes=outcomes,
            average_timings_ms=Timings(**{
                name: round(value, 2) if value is not None else None
                for name, value in zip(timing_fields, averages, strict=True)
            }),
        )


@router.get("/stats/activity", response_model=QueryActivity)
def query_activity(backend: Backend, days: int = Query(14, ge=1, le=90)):
    """Summarize recorded query activity for UTC days, including today."""
    current_day = datetime.now(UTC).date()
    first_day = current_day - timedelta(days=days - 1)
    daily = {first_day + timedelta(days=offset): 0 for offset in range(days)}
    modes = dict.fromkeys(("semantic", "keyword", "hybrid"), 0)
    coverage = dict.fromkeys(("verified", "partial", "insufficient"), 0)
    response_count = 0
    total_response_ms = 0.0

    day = cast(func.timezone("UTC", QueryRecord.created_at), Date)
    duration = QueryRecord.retrieval_ms + func.coalesce(QueryRecord.generation_ms, 0.0)
    with backend.db.sessions() as session:
        rows = session.execute(select(
            day, QueryRecord.mode, QueryRecord.operation, QueryRecord.outcome,
            func.count(), func.count(duration), func.sum(duration),
        ).where(
            QueryRecord.created_at >= datetime.combine(first_day, time.min, UTC),
            QueryRecord.created_at < datetime.combine(current_day + timedelta(days=1), time.min, UTC),
        ).group_by(day, QueryRecord.mode, QueryRecord.operation, QueryRecord.outcome))
        for recorded_day, mode, operation, outcome, count, measured, total in rows:
            daily[recorded_day] += count
            if mode in modes:
                modes[mode] += count
            if operation == "chat" and outcome in coverage:
                coverage[outcome] += count
                response_count += measured
                total_response_ms += total or 0

    return QueryActivity(
        daily_queries=[DailyQueryCount(date=day, count=count) for day, count in daily.items()],
        retrieval_modes=modes, citation_coverage=coverage, response_count=response_count,
        average_response_ms=round(total_response_ms / response_count, 2) if response_count else None,
    )
