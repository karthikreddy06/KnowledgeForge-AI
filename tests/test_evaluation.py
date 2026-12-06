import csv
import io
import time
from math import log2

import pytest
from sqlalchemy import select

from backend.app.core.migrations import revisions
from backend.app.evaluation.dataset import generation_sample, load_dataset
from backend.app.evaluation.metrics import rank_metrics
from backend.app.evaluation.runner import RunOptions, report_csv


def test_rank_metrics_grade_discount_duplicates_and_missing_results():
    measures = rank_metrics(["wrong", "b", "b"], {"a": 3, "b": 1}, 4)
    assert measures["precision"] == 0.25
    assert measures["recall"] == 0.5
    assert measures["hit_rate"] == 1
    assert measures["reciprocal_rank"] == 0.5
    assert measures["ndcg"] == pytest.approx((1 / log2(3)) / (7 + 1 / log2(3)))
    assert rank_metrics([], {"a": 1}, 4) == dict.fromkeys(measures, 0)
    assert rank_metrics(["b"], {}, 4) is None
    with pytest.raises(ValueError):
        rank_metrics([], {"a": 1}, 0)


def test_dataset_is_frozen_valid_and_stratified_without_a_retriever():
    fixture = load_dataset()
    assert fixture.metadata()["documents"] == 12
    assert fixture.metadata()["passages"] == fixture.metadata()["questions"] == 48
    assert fixture.metadata()["answerable"] == 42
    sample = generation_sample(fixture, 16)
    assert sample == generation_sample(fixture, 16)
    assert len(sample) == 16
    assert sum(item.id in sample and not item.relevant for item in fixture.questions) == 2
    assert any(len(item.relevant) > 1 for item in fixture.questions)
    with pytest.raises(ValueError):
        RunOptions(configurations=["hybrid", "hybrid"])


def test_csv_export_quotes_excerpt_punctuation_and_leaves_unanswerable_metrics_blank():
    row = {
        "configuration": "keyword", "question_id": "test", "category": "unanswerable",
        "question": 'Is "red, blue" provided?', "expected_answer": None, "expected": [],
        "retrieved": [{"passage_id": "other"}], "metrics": None,
        "timings": {"retrieval_ms": 2.25, "rerank_ms": None},
        "answer": {"abstained": True, "text": "Unable to answer."},
    }
    record, = csv.DictReader(io.StringIO(report_csv({"rows": [row]})))
    assert record["question"] == row["question"]
    assert record["retrieved_evidence"] == "other"
    assert record["abstained"] == "True"
    assert record["precision"] == ""


def wait_for_run(client, options):
    result = client.post("/evaluation/runs", json=options)
    assert result.status_code == 202, result.text
    identifier = result.json()["id"]
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        status = client.get(f"/evaluation/runs/{identifier}").json()
        if status["status"] in {"completed", "failed", "cancelled"}:
            assert status["status"] == "completed", status
            return identifier
        time.sleep(0.1)
    client.post(f"/evaluation/runs/{identifier}/cancel")
    pytest.fail("Evaluation run did not finish before the test deadline")


@pytest.mark.live
def test_evaluation_api_isolation_and_repeatability(live_client):
    client, _ = live_client
    dataset = client.get("/evaluation/dataset").json()
    assert dataset["questions"] == 48
    before = client.get("/stats").json()
    options = {"configurations": ["keyword", "semantic"], "top_k": 3, "generation_sample": 0}
    first = wait_for_run(client, options)
    second = wait_for_run(client, options)
    api = f"/evaluation/runs/{second}"
    one = client.get(f"/evaluation/runs/{first}/report").json()
    two = client.get(f"{api}/report").json()
    assert two["completed"] == 96
    assert client.get("/stats").json() == before

    def ranks(report):
        return [(row["question_id"], row["configuration"], row["retrieved"], row["metrics"]) for row in report["rows"]]

    assert ranks(one) == ranks(two)
    assert len([row for row in two["rows"] if row["metrics"] is None]) == 12
    assert all(row["answer"] is None for row in two["rows"])
    exported = client.get(f"{api}/export?format=csv")
    assert exported.status_code == 200
    assert len(list(csv.DictReader(io.StringIO(exported.text)))) == 96
    assert client.get(f"{api}/export?format=json").json() == two
    assert client.post(f"{api}/cancel").status_code == 409
    assert client.post("/evaluation/runs", json={**options, "generation_sample": 60}).status_code == 422
    with client.app.state.services.db.engine.connect() as connection:
        assert list(connection.scalars(select(revisions.c.version))) == [1]


@pytest.mark.live
def test_evaluation_cancels_without_reporting_a_full_result(live_client):
    client, _ = live_client
    response = client.post("/evaluation/runs", json={"generation_sample": 0})
    assert response.status_code == 202
    identifier = response.json()["id"]
    path = f"/evaluation/runs/{identifier}"
    cancellation = client.post(f"{path}/cancel")
    assert cancellation.status_code == 202, cancellation.text
    assert cancellation.json()["status"] == "cancelling"
    for _ in range(240):
        status = client.get(path).json()
        if status["status"] == "cancelled":
            break
        time.sleep(0.1)
    else:
        pytest.fail("Cancellation did not finish before the test deadline")
    assert status["completed"] < status["total"]
    report = client.get(f"{path}/report")
    if status["completed"]:
        assert report.json()["completed"] == status["completed"]
    else:
        assert report.status_code == 409
