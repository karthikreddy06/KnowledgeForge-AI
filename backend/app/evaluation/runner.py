import asyncio
import csv
import io
import json
import logging
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from time import perf_counter
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from ..core.config import RuntimeSettings
from ..core.errors import AppError
from ..core.services import Services
from ..schemas import SearchRequest
from ..services.chat import generate_from_evidence
from ..services.citations import INSUFFICIENT
from ..services.retrieval import elapsed
from .dataset import Dataset, Question, generation_sample, load_dataset
from .metrics import rank_metrics, summarize
from .workspace import EvaluationWorkspace

logger = logging.getLogger(__name__)
Configuration = Literal["semantic", "keyword", "hybrid", "hybrid_reranked"]
CONFIGURATIONS: tuple[Configuration, ...] = ("semantic", "keyword", "hybrid", "hybrid_reranked")
ACTIVE = {"queued", "preparing", "running", "cancelling"}


class RunOptions(BaseModel):
    configurations: list[Configuration] = Field(default_factory=lambda: list(CONFIGURATIONS), min_length=1, max_length=4)
    top_k: int = Field(5, ge=1, le=30)
    generation_sample: int = Field(8, ge=0, le=60)

    @field_validator("configurations")
    @classmethod
    def unique_modes(cls, modes):
        if len(modes) != len(set(modes)):
            raise ValueError("Choose each retrieval configuration once")
        return modes


def now():
    return datetime.now(UTC).isoformat()


def atomic_json(path: Path, data: dict) -> None:
    staging = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    try:
        staging.write_text(json.dumps(data, ensure_ascii=False) + "\n", encoding="utf-8")
        staging.replace(path)
    finally:
        staging.unlink(missing_ok=True)


def report_csv(report: dict) -> str:
    output = io.StringIO(newline="")
    fields = (
        "configuration", "question_id", "category", "question", "answerable", "expected_answer",
        "expected_evidence", "retrieved_evidence", "precision", "recall", "hit_rate", "reciprocal_rank",
        "ndcg", "retrieval_ms", "rerank_ms", "response_ms", "generation_ms", "valid_references",
        "invalid_references", "evidence_coverage", "abstained", "generated_answer",
    )
    writer = csv.DictWriter(output, fieldnames=fields)
    writer.writeheader()
    for row in report["rows"]:
        answer = row["answer"] or {}
        writer.writerow({
            "configuration": row["configuration"], "question_id": row["question_id"],
            "category": row["category"], "question": row["question"], "answerable": bool(row["expected"]),
            "expected_answer": row["expected_answer"],
            "expected_evidence": ";".join(item["passage_id"] for item in row["expected"]),
            "retrieved_evidence": ";".join(item["passage_id"] for item in row["retrieved"]),
            **(row["metrics"] or {}),
            "retrieval_ms": row["timings"]["retrieval_ms"], "rerank_ms": row["timings"]["rerank_ms"],
            **{key: answer.get(key) for key in (
                "response_ms", "generation_ms", "valid_references", "invalid_references",
                "evidence_coverage", "abstained",
            )},
            "generated_answer": answer.get("text"),
        })
    return output.getvalue()


class EvaluationRuns:
    def __init__(self, services: Services):
        self.services = services
        settings = services.settings
        self.root = settings.evaluation_dir or settings.upload_dir.parent / "evaluation"
        self.job: asyncio.Task | None = None
        self.active_id: str | None = None
        self.cancelled = asyncio.Event()

    def metadata(self) -> dict:
        dataset = load_dataset()
        return {**dataset.metadata(), "configurations": list(CONFIGURATIONS)}

    def history(self) -> list[dict]:
        return sorted(
            (json.loads(path.read_text()) for path in self.root.glob("*.run.json")),
            key=lambda item: item["created_at"], reverse=True,
        )[:50]

    def recover(self) -> None:
        for path in self.root.glob("*.run.json"):
            run = json.loads(path.read_text())
            if run["status"] in ACTIVE:
                atomic_json(path, {**run, "status": "failed", "finished_at": now(), "error": "The evaluator stopped before completion."})

    def status(self, run_id: UUID) -> dict:
        path = self.root / f"{run_id}.run.json"
        if not path.is_file():
            raise AppError(404, "evaluation_not_found", "Evaluation run not found")
        return json.loads(path.read_text())

    def report(self, run_id: UUID) -> dict:
        path = self.root / f"{run_id}.report.json"
        if not path.is_file():
            self.status(run_id)
            raise AppError(409, "evaluation_result_unavailable", "This run has no saved results yet")
        return json.loads(path.read_text())

    def start(self, options: RunOptions) -> dict:
        if self.job is not None and not self.job.done():
            raise AppError(409, "evaluation_busy", "An evaluation run is already active")
        dataset = load_dataset()
        if options.generation_sample > len(dataset.questions):
            raise AppError(422, "evaluation_sample_too_large", "Generation sample exceeds the question count")
        run_id = str(uuid4())
        run = {
            "id": run_id, "created_at": now(), "finished_at": None, "status": "queued", "completed": 0,
            "total": len(dataset.questions) * len(options.configurations), "current": None, "error": None,
            "options": options.model_dump(mode="json"), "dataset": dataset.metadata(),
        }
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        atomic_json(self.root / f"{run_id}.run.json", run)
        self.active_id = run_id
        self.cancelled.clear()
        self.job = asyncio.create_task(self._run(run, options, dataset))
        return run

    def cancel(self, run_id: UUID) -> dict:
        run = self.status(run_id)
        if str(run_id) != self.active_id or run["status"] not in ACTIVE:
            raise AppError(409, "evaluation_not_active", "This evaluation is no longer active")
        self.cancelled.set()
        run["status"] = "cancelling"
        atomic_json(self.root / f"{run_id}.run.json", run)
        return run

    async def close(self):
        if self.job is not None and not self.job.done():
            self.cancelled.set()
            await self.job

    async def _run(self, run: dict, options: RunOptions, dataset: Dataset):
        run_id = run["id"]
        status_path = self.root / f"{run_id}.run.json"
        sample = generation_sample(dataset, options.generation_sample)
        settings = self.services.settings
        runtime = RuntimeSettings(ollama_model=settings.ollama_model, ollama_timeout=settings.ollama_timeout)
        workspace = None
        rows = []
        started = perf_counter()
        setup_ms = None
        try:
            run["status"] = "preparing"
            atomic_json(status_path, run)
            if not self.cancelled.is_set():
                workspace = await run_in_threadpool(EvaluationWorkspace, self.services, dataset)
                for mode in options.configurations:
                    if self.cancelled.is_set():
                        break
                    await run_in_threadpool(self._search, workspace, dataset.questions[0], mode, options.top_k, runtime)
                setup_ms = elapsed(started)
                expected = {passage_id: (title, text) for passage_id, title, text in workspace.passages.values()}
                run["status"] = "running"
                for configuration in options.configurations:
                    for question in dataset.questions:
                        if self.cancelled.is_set():
                            break
                        run["current"] = {"configuration": configuration, "question_id": question.id}
                        atomic_json(status_path, run)
                        row = await self._case(workspace, expected, question, configuration, options.top_k, runtime, sample)
                        rows.append(row)
                        run["completed"] = len(rows)
                    if self.cancelled.is_set():
                        break
            run["status"] = "cancelled" if self.cancelled.is_set() else "completed"
        except Exception:
            logger.exception("Evaluation run failed")
            run["status"] = "failed"
            run["error"] = "Evaluation interrupted by a dependency or application error. Check API logs for the cause."
        finally:
            if workspace is not None:
                await run_in_threadpool(workspace.close)
            run["finished_at"] = now()
            run["current"] = None
            if rows:
                report = {
                    **run, "elapsed_ms": elapsed(started), "setup_ms": setup_ms,
                    "runtime": runtime.model_dump(mode="json"),
                    "embedding_model": settings.embedding_model,
                    "reranker_model": settings.reranker_model,
                    "hardware_settings": {"torch_threads": settings.torch_threads, "rerank_batch_size": settings.rerank_batch_size},
                    "generation_question_ids": sorted(sample),
                    "summary": [summarize(mode, [row for row in rows if row["configuration"] == mode])
                                for mode in options.configurations if any(row["configuration"] == mode for row in rows)],
                    "rows": rows,
                }
                atomic_json(self.root / f"{run_id}.report.json", report)
            atomic_json(status_path, run)
            self.active_id = None

    @staticmethod
    def _search(workspace: EvaluationWorkspace, question: Question, configuration: Configuration, k: int, runtime: RuntimeSettings):
        mode = "hybrid" if configuration == "hybrid_reranked" else configuration
        return workspace.retrieval.search(
            SearchRequest(query=question.question, top_k=k, rerank=configuration == "hybrid_reranked"), mode, runtime,
        )

    async def _case(self, workspace, expected, question, configuration, k, runtime, sample):
        started = perf_counter()
        result = await run_in_threadpool(self._search, workspace, question, configuration, k, runtime)
        hits = [{
            "rank": rank, "passage_id": workspace.passages[hit.chunk.id][0], "document": hit.filename,
            "text": hit.chunk.text, "semantic_score": hit.semantic_score, "keyword_score": hit.keyword_score,
            "rrf_score": hit.rrf_score, "rerank_score": hit.rerank_score,
        } for rank, hit in enumerate(result.results, 1)]
        answer = None
        if question.id in sample:
            try:
                text, citations, coverage = await generate_from_evidence(
                    self.services.ollama, question.question, result, runtime, [],
                )
            except AppError as exc:
                # A failed provider call stays distinguishable from an abstention and a retrieval miss.
                answer = {"error": exc.body["detail"]}
            else:
                cited = Counter(workspace.passages[citation.chunk_id][0] for citation in citations)
                invalid = len(coverage.invalid_references)
                answer = {
                    "text": text, "abstained": text == INSUFFICIENT, "valid_references": max(0, coverage.checked_references - invalid),
                    "invalid_references": invalid, "invalid_reference_details": coverage.invalid_references,
                    "evidence_coverage": len(cited.keys() & question.relevant.keys()) / len(question.relevant)
                    if question.relevant else None,
                    "citation_passage_ids": list(cited), "response_ms": elapsed(started),
                    "generation_ms": result.timings.generation_ms,
                }
        return {
            "configuration": configuration, "question_id": question.id, "category": question.category,
            "question": question.question, "expected_answer": question.expected_answer,
            "expected": [{"passage_id": key, "grade": grade, "document": expected[key][0], "text": expected[key][1]}
                         for key, grade in question.relevant.items()],
            "retrieved": hits, "metrics": rank_metrics([hit["passage_id"] for hit in hits], question.relevant, k),
            "timings": result.timings.model_dump(), "answer": answer,
        }
