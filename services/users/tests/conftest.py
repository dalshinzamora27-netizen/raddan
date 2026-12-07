"""Integration tests run against a real PostgreSQL database (raddan_test by default)."""

import asyncio
import os
from pathlib import Path

import asyncpg
import pytest
from alembic import command
from alembic.config import Config
from fakeredis import FakeAsyncRedis
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.config import Settings
from app.main import app

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL", "postgresql+asyncpg://raddan:raddan@localhost:5433/raddan_test"
)
SERVICE_DIR = Path(__file__).resolve().parents[1]


async def _create_database() -> None:
    url = make_url(TEST_DATABASE_URL)
    conn = await asyncpg.connect(
        user=url.username, password=url.password, host=url.host, port=url.port or 5432, database="postgres"
    )
    try:
        exists = await conn.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", url.database)
        if exists:
            await conn.execute(f'DROP DATABASE "{url.database}" WITH (FORCE)')
        await conn.execute(f'CREATE DATABASE "{url.database}"')
    finally:
        await conn.close()


@pytest.fixture(scope="session", autouse=True)
def database() -> None:
    """Fresh database with the real migrations applied, once per test session."""
    asyncio.run(_create_database())
    config = Config(str(SERVICE_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(SERVICE_DIR / "migrations"))
    config.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)
    command.upgrade(config, "head")


@pytest.fixture
async def engine():
    engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    yield engine
    async with engine.begin() as conn:
        await conn.execute(text("TRUNCATE usuarios, comandos CASCADE"))
    await engine.dispose()


@pytest.fixture
def redis() -> FakeAsyncRedis:
    return FakeAsyncRedis()


@pytest.fixture
async def client(engine, redis):
    app.state.settings = Settings(
        database_url=TEST_DATABASE_URL,
        database_read_url=TEST_DATABASE_URL,
        redis_url="redis://unused",
        jwt_secret="test-secret-with-at-least-32-bytes!!",
    )
    app.state.write_engine = engine
    app.state.read_engine = engine
    app.state.redis = redis
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://users") as http:
        yield http


async def register(client: AsyncClient, email: str = "ana@example.com", password: str = "clave-segura") -> dict:
    response = await client.post(
        "/auth/register", json={"nombre": "Ana", "email": email, "password": password}
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
async def user(client) -> dict:
    """A registered user, with the X-User-Id header the gateway would add."""
    tokens = await register(client)
    return {**tokens, "headers": {"X-User-Id": tokens["usuario"]["id"]}}
