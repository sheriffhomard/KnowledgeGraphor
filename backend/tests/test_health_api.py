"""Backend health, readiness, and entities API tests."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "knowledgegraphor-api"
    assert "X-Request-ID" in response.headers


def test_readiness_endpoint(client: TestClient) -> None:
    response = client.get("/api/v1/ready")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ready"
    assert payload["checks"]["database"]["status"] == "ok"
    assert payload["checks"]["fileStorage"]["status"] == "ok"


def test_entities_endpoint_starts_empty(client: TestClient) -> None:
    response = client.get("/api/v1/entities")
    assert response.status_code == 200
    assert response.json() == {"entities": []}
