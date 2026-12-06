from datetime import UTC, datetime, time, timedelta

import pytest

from backend.app.models import QueryRecord


@pytest.mark.live
def test_query_activity_uses_recorded_utc_days_and_measured_chat_latency(live_client):
    client, _ = live_client
    today = datetime.now(UTC).date()
    yesterday = today - timedelta(days=1)
    older = today - timedelta(days=3)
    endpoint = "/stats/activity?days=2"
    before = client.get(endpoint)
    assert before.status_code == 200
    prior = before.json()

    with client.app.state.services.db.sessions.begin() as session:
        for day, operation, mode, outcome, retrieval, generation in [
            (yesterday, "search", "keyword", "completed", 14, None),
            (today, "chat", "hybrid", "verified", 40, 400),
            (today, "chat", "semantic", "insufficient", 50, None),
            (today, "chat", "hybrid", "service_unavailable", 45, 600),
            (older, "search", "semantic", "completed", 20, None),
        ]:
            session.add(QueryRecord(
                created_at=datetime.combine(day, time(hour=12), UTC), query="Activity test",
                operation=operation, mode=mode, outcome=outcome, retrieval_ms=retrieval,
                generation_ms=generation, result_count=0,
            ))

    updated = client.get(endpoint)
    assert updated.status_code == 200
    report = updated.json()
    assert report["daily_queries"] == [
        {"date": yesterday.isoformat(), "count": prior["daily_queries"][0]["count"] + 1},
        {"date": today.isoformat(), "count": prior["daily_queries"][1]["count"] + 3},
    ]
    assert report["retrieval_modes"] == {
        mode: prior["retrieval_modes"][mode] + delta
        for mode, delta in (("keyword", 1), ("hybrid", 2), ("semantic", 1))
    }
    assert report["citation_coverage"]["verified"] == prior["citation_coverage"]["verified"] + 1
    assert report["citation_coverage"]["insufficient"] == prior["citation_coverage"]["insufficient"] + 1
    assert report["response_count"] == prior["response_count"] + 2
    previous_total = (prior["average_response_ms"] or 0) * prior["response_count"]
    assert report["average_response_ms"] == pytest.approx((previous_total + 490) / report["response_count"], abs=0.01)
    assert client.get("/stats/activity?days=0").status_code == 422
