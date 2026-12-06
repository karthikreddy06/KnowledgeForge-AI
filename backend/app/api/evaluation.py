from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.responses import Response

from ..evaluation.runner import EvaluationRuns, RunOptions, report_csv

router = APIRouter(prefix="/evaluation", tags=["Evaluation"])


def evaluator(request: Request) -> EvaluationRuns:
    return request.app.state.evaluator


@router.get("/dataset")
def dataset(request: Request):
    """Describe the independent, versioned benchmark fixture."""
    return evaluator(request).metadata()


@router.get("/runs")
def history(request: Request):
    """List recently saved benchmark runs."""
    return evaluator(request).history()


@router.post("/runs", status_code=202)
async def start(request: Request, options: RunOptions):
    """Schedule a local benchmark using the isolated corpus."""
    return evaluator(request).start(options)


@router.get("/runs/{run_id}")
def status(request: Request, run_id: UUID):
    """Get current progress or terminal state."""
    return evaluator(request).status(run_id)


@router.post("/runs/{run_id}/cancel", status_code=202)
async def cancel(request: Request, run_id: UUID):
    """Stop after the current benchmark case."""
    return evaluator(request).cancel(run_id)


@router.get("/runs/{run_id}/report")
def report(request: Request, run_id: UUID):
    """Get saved aggregates and per-question outcomes."""
    return evaluator(request).report(run_id)


@router.get("/runs/{run_id}/export")
def export(request: Request, run_id: UUID, format: Literal["json", "csv"] = "json"):
    """Download a completed or partial benchmark artifact."""
    result = evaluator(request).report(run_id)
    headers = {"Content-Disposition": f'attachment; filename="knowledgeforge-evaluation-{run_id}.{format}"'}
    if format == "csv":
        return Response(report_csv(result), media_type="text/csv", headers=headers)
    from fastapi.responses import JSONResponse

    return JSONResponse(result, headers=headers)
