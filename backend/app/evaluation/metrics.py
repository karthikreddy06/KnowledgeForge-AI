from math import log2
from statistics import mean


def rank_metrics(ranked: list[str], relevance: dict[str, int], k: int) -> dict[str, float] | None:
    """Measure binary relevance except for graded nDCG. Empty qrels are reported separately."""
    if k < 1:
        raise ValueError("K must be at least 1")
    positive = {key: grade for key, grade in relevance.items() if grade > 0}
    if not positive:
        return None
    seen = set()
    grades = []
    for key in ranked[:k]:
        grades.append(0 if key in seen else positive.get(key, 0))
        seen.add(key)
    found = sum(grade > 0 for grade in grades)
    first = next((rank for rank, grade in enumerate(grades, 1) if grade > 0), None)

    def dcg(values):
        return sum((2**grade - 1) / log2(rank + 1) for rank, grade in enumerate(values, 1))

    return {
        "precision": found / k,
        "recall": found / len(positive),
        "hit_rate": float(found > 0),
        "reciprocal_rank": 1 / first if first else 0.0,
        "ndcg": dcg(grades) / dcg(sorted(positive.values(), reverse=True)[:k]),
    }


def average(values):
    included = [value for value in values if value is not None]
    return round(mean(included), 6) if included else None


def summarize(config: str, rows: list[dict]) -> dict:
    answerable = [row for row in rows if row["metrics"] is not None]
    unanswerable = [row for row in rows if row["metrics"] is None]
    attempted = [row["answer"] for row in rows if row["answer"] is not None]
    answers = [row["answer"] for row in answerable if row["answer"] is not None and "error" not in row["answer"]]
    unknown = [row["answer"] for row in unanswerable if row["answer"] is not None and "error" not in row["answer"]]
    evaluated = answers + unknown
    valid_refs = sum(item["valid_references"] for item in evaluated)
    invalid_refs = sum(item["invalid_references"] for item in evaluated)
    return {
        "configuration": config,
        "questions": len(rows),
        "answerable": len(answerable),
        "unanswerable": len(unanswerable),
        "precision_at_k": average(row["metrics"]["precision"] for row in answerable),
        "recall_at_k": average(row["metrics"]["recall"] for row in answerable),
        "hit_rate_at_k": average(row["metrics"]["hit_rate"] for row in answerable),
        "mrr_at_k": average(row["metrics"]["reciprocal_rank"] for row in answerable),
        "ndcg_at_k": average(row["metrics"]["ndcg"] for row in answerable),
        "retrieval_ms": average(row["timings"]["retrieval_ms"] for row in rows),
        "rerank_ms": average(row["timings"]["rerank_ms"] for row in rows),
        "response_ms": average(item["response_ms"] for item in evaluated),
        "generation_ms": average(item["generation_ms"] for item in evaluated),
        "generation_attempts": len(attempted),
        "generation_errors": len(attempted) - len(evaluated),
        "ollama_calls": sum(item["generation_ms"] is not None for item in evaluated),
        "citation_reference_validity": round(valid_refs / (valid_refs + invalid_refs), 6)
        if valid_refs + invalid_refs else None,
        "valid_references": valid_refs,
        "invalid_references": invalid_refs,
        "evidence_coverage": average(item["evidence_coverage"] for item in answers),
        "unanswerable_generation_attempts": len(unknown),
        "unanswerable_abstention": average(float(item["abstained"]) for item in unknown),
        "unanswerable_empty_retrieval": average(float(not row["retrieved"]) for row in unanswerable),
    }
