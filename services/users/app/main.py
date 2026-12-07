from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import Settings
from app.routers import auth, commands, favorites, me


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = Settings.from_env()
    app.state.settings = settings
    # Small pools per replica: many service replicas must not exhaust PostgreSQL connections.
    app.state.write_engine = create_async_engine(settings.database_url, pool_size=5, max_overflow=5)
    app.state.read_engine = create_async_engine(settings.database_read_url, pool_size=5, max_overflow=5)
    app.state.redis = Redis.from_url(settings.redis_url)
    yield
    await app.state.write_engine.dispose()
    await app.state.read_engine.dispose()
    await app.state.redis.aclose()


app = FastAPI(
    title="Raddan · Servicio de usuarios",
    description="Cuentas, preferencias, favoritos, historial y métricas de accesibilidad.",
    version="0.1.0",
    lifespan=lifespan,
)

for router in (auth.router, me.router, favorites.router, commands.router):
    app.include_router(router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "users"}
