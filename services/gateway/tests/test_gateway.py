"""Gateway: routing, identity header, authentication, rate limiting and failures (spec 004)."""

import time

import httpx
import jwt
import pytest
from fakeredis import FakeAsyncRedis
from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.main import create_app

SECRET = "test-secret-with-at-least-32-bytes!!"
UPSTREAMS = {"users": "http://users", "assistant": "http://assistant", "media": "http://media"}


def token(sub: str = "user-1", secret: str = SECRET, exp_in: int = 900) -> str:
    now = int(time.time())
    return jwt.encode({"sub": sub, "iat": now, "exp": now + exp_in}, secret, algorithm="HS256")


class Upstreams:
    """Records what the gateway sends to the internal services."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.down = False

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("down", request=request)
        self.requests.append(request)
        return httpx.Response(200, json={"ok": True}, headers={"X-Cache": "HIT", "X-Internal": "secret"})


@pytest.fixture
def upstreams() -> Upstreams:
    return Upstreams()


@pytest.fixture
async def client(upstreams):
    settings = Settings(jwt_secret=SECRET, upstreams=UPSTREAMS, rate_limit_per_minute=5)
    app = create_app(settings)
    app.state.settings = settings
    app.state.redis = FakeAsyncRedis()
    app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(upstreams.handler))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://gateway") as http:
        yield http


@pytest.mark.parametrize(
    ("public", "internal"),
    [
        ("/api/assistant/interpret", "http://assistant/interpret"),
        ("/api/media/youtube/search", "http://media/youtube/search"),
        ("/api/auth/login", "http://users/auth/login"),
    ],
)
async def test_routes_to_the_right_service(client, upstreams, public, internal) -> None:
    response = await client.post(public, json={"a": 1}, params={"q": "gatos"})
    assert response.status_code == 200
    sent = upstreams.requests[0]
    assert str(sent.url).split("?")[0] == internal
    assert sent.url.params["q"] == "gatos"
    assert sent.content == b'{"a":1}'


async def test_users_routes_require_a_session(client, upstreams) -> None:
    assert (await client.get("/api/users/me")).status_code == 401
    assert upstreams.requests == []


async def test_valid_token_adds_the_user_id(client, upstreams) -> None:
    response = await client.get("/api/users/me", headers={"Authorization": f"Bearer {token('abc')}"})
    assert response.status_code == 200
    assert str(upstreams.requests[0].url) == "http://users/users/me"
    assert upstreams.requests[0].headers["X-User-Id"] == "abc"


async def test_a_client_cannot_forge_its_identity(client, upstreams) -> None:
    await client.post("/api/assistant/interpret", json={}, headers={"X-User-Id": "someone-else"})
    assert "X-User-Id" not in upstreams.requests[0].headers


@pytest.mark.parametrize(
    "authorization",
    [f"Bearer {token(secret='otro-secreto-de-al-menos-32-bytes!!')}", f"Bearer {token(exp_in=-10)}", "Basic abc"],
)
async def test_invalid_or_expired_tokens_are_rejected(client, upstreams, authorization) -> None:
    response = await client.post("/api/assistant/interpret", json={}, headers={"Authorization": authorization})
    assert response.status_code == 401
    assert upstreams.requests == []


async def test_guests_can_use_the_assistant(client, upstreams) -> None:
    assert (await client.post("/api/assistant/interpret", json={})).status_code == 200


async def test_rnf06_rate_limit(client) -> None:
    for _ in range(5):
        assert (await client.post("/api/assistant/interpret", json={})).status_code == 200
    response = await client.post("/api/assistant/interpret", json={})
    assert response.status_code == 429
    assert "retry-after" in response.headers


async def test_rate_limit_is_per_user(client) -> None:
    for _ in range(5):
        await client.post("/api/assistant/interpret", json={})
    authed = {"Authorization": f"Bearer {token('u2')}"}
    assert (await client.post("/api/assistant/interpret", json={}, headers=authed)).status_code == 200


async def test_only_safe_response_headers_are_forwarded(client) -> None:
    response = await client.get("/api/media/youtube/search")
    assert response.headers["x-cache"] == "HIT"
    assert "x-internal" not in response.headers


async def test_service_down_returns_502(client, upstreams) -> None:
    upstreams.down = True
    assert (await client.post("/api/assistant/interpret", json={})).status_code == 502


async def test_unknown_route(client) -> None:
    assert (await client.get("/api/admin/secrets")).status_code == 404


async def test_health(client) -> None:
    assert (await client.get("/health")).json() == {"status": "ok", "service": "gateway"}


async def test_health_all_reports_each_service(client, upstreams) -> None:
    assert (await client.get("/health/all")).json() == {
        "gateway": "ok",
        "users": "ok",
        "assistant": "ok",
        "media": "ok",
    }
