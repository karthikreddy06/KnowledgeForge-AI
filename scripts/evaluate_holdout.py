"""Re-run independently labeled holdout cases using the frozen corpus and hybrid reranking."""

import argparse
import asyncio
import hashlib
import json
from pathlib import Path

from backend.app.core.config import RuntimeSettings, Settings
from backend.app.core.services import Services
from backend.app.evaluation.dataset import DATASET_DIR, Dataset, load_dataset
from backend.app.evaluation.metrics import summarize
from backend.app.evaluation.runner import EvaluationRuns
from backend.app.evaluation.workspace import EvaluationWorkspace


async def run(output: Path) -> None:
    corpus = (DATASET_DIR / "corpus.json").read_bytes()
    questions = (DATASET_DIR / "holdout.json").read_bytes()
    digest = hashlib.sha256(corpus + b"\x00" + questions).hexdigest()
    holdout = Dataset.model_validate({**json.loads(corpus), "questions": json.loads(questions), "digest": digest})
    services = Services(Settings())
    workspace = None
    try:
        workspace = EvaluationWorkspace(services, load_dataset())
        runner = EvaluationRuns(services)
        expected = {key: (title, excerpt) for key, title, excerpt in workspace.passages.values()}
        mode = "hybrid_reranked"
        sample = {question.id for question in holdout.questions}
        runtime = RuntimeSettings(ollama_model=services.settings.ollama_model)
        rows = [
            await runner._case(workspace, expected, query, mode, 5, runtime, sample)
            for query in holdout.questions
        ]
        report = {
            "dataset": holdout.metadata(), "configuration": mode, "top_k": 5,
            "summary": summarize(mode, rows), "rows": rows,
        }
        output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(json.dumps(report["summary"], indent=2))
    finally:
        if workspace is not None:
            workspace.close()
        await services.ollama.close()
        services.vectors.close()
        services.db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    asyncio.run(run(parser.parse_args().output))
