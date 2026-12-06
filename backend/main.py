import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool

if __package__:
    from .app.api import chat, documents, evaluation, search, system
    from .app.core.browser_origin import BrowserOriginMiddleware
    from .app.core.config import Settings
    from .app.core.errors import AppError, ServiceUnavailable
    from .app.core.services import Services
    from .app.core.upload_limits import UploadLimitMiddleware
    from .app.evaluation.runner import EvaluationRuns
else:
    from app.api import chat, documents, evaluation, search, system
    from app.core.browser_origin import BrowserOriginMiddleware
    from app.core.config import Settings
    from app.core.errors import AppError, ServiceUnavailable
    from app.core.services import Services
    from app.core.upload_limits import UploadLimitMiddleware
    from app.evaluation.runner import EvaluationRuns

logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        services = Services(settings)
        application.state.services = services
        evaluator = EvaluationRuns(services)
        application.state.evaluator = evaluator
        try:
            try:
                await run_in_threadpool(services.db.initialize)
                await run_in_threadpool(services.ingestion.recover)
            except SQLAlchemyError:
                logger.warning("PostgreSQL unavailable during startup. Requests will retry the connection.")
            try:
                await run_in_threadpool(evaluator.recover)
            except (OSError, ValueError):
                logger.warning("The evaluation history could not be recovered during startup.")
            yield
        finally:
            await evaluator.close()
            await services.ollama.close()
            await run_in_threadpool(services.vectors.close)
            await run_in_threadpool(services.db.close)

    app = FastAPI(
        title="KnowledgeForge AI", version="1.2.0", lifespan=lifespan,
        description="Local document ingestion, hybrid retrieval and evidence-backed chat.",
    )
    app.add_middleware(UploadLimitMiddleware)
    app.add_middleware(BrowserOriginMiddleware, allowed_origins=settings.cors_origins)
    if settings.cors_origins:
        app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins,
                           allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Content-Type"])

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, error: AppError):
        return JSONResponse(error.body, status_code=error.status)

    @app.exception_handler(SQLAlchemyError)
    async def handle_database_error(request: Request, error: SQLAlchemyError):
        logger.error("PostgreSQL request failed (%s)", type(error).__name__)
        failure = ServiceUnavailable("PostgreSQL")
        return JSONResponse(failure.body, status_code=failure.status)

    @app.get("/", tags=["System"])
    def home():
        return {"message": "Welcome to KnowledgeForge AI"}

    for module in (documents, search, chat, system, evaluation):
        app.include_router(module.router)
    return app


app = create_app()
