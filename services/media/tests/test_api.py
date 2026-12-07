"""Integration tests for the HTTP API."""

import pytest
from fastapi.testclient import TestClient

from app.domain.youtube_search import YouTubeSearchService
from app.main import app


@pytest.fixture
def client(youtube, redis, clock):
    # Without the context manager the lifespan does not run, so no real Redis or YouTube is used.
    app.state.youtube_search = YouTubeSearchService(youtube, redis, clock=clock, daily_limit=2)
    return TestClient(app)


def test_health(client) -> None:
    assert client.get("/health").json() == {"status": "ok", "service": "media"}


def test_search_returns_results_and_cache_header(client) -> None:
    first = client.get("/youtube/search", params={"q": "cocina peruana"})
    second = client.get("/youtube/search", params={"q": "cocina peruana"})

    assert first.status_code == 200
    assert first.headers["X-Cache"] == "MISS"
    assert second.headers["X-Cache"] == "HIT"
    body = first.json()
    assert body["consulta"] == "cocina peruana"
    assert len(body["resultados"]) == 5
    assert set(body["resultados"][0]) == {"id", "titulo", "canal", "miniatura", "duracion_segundos"}


def test_youtube_down_returns_503(client, youtube) -> None:
    youtube.fail = True
    assert client.get("/youtube/search", params={"q": "gatos"}).status_code == 503


def test_quota_exceeded_returns_429(client) -> None:
    for topic in ("a", "b"):
        client.get("/youtube/search", params={"q": topic}, headers={"X-User-Id": "u1"})
    response = client.get("/youtube/search", params={"q": "c"}, headers={"X-User-Id": "u1"})
    assert response.status_code == 429


@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": "a" * 201}])
def test_invalid_query_returns_422(client, params) -> None:
    assert client.get("/youtube/search", params=params).status_code == 422


def test_cors_exposes_cache_header(client) -> None:
    response = client.get(
        "/youtube/search", params={"q": "gatos"}, headers={"Origin": "http://localhost:5173"}
    )
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "x-cache" in response.headers["access-control-expose-headers"].lower()
