import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis

from app.config import Settings
from app.proxy import router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.settings = Settings.from_env()
    app.state.redis = Redis.from_url(app.state.settings.redis_url)
    # One shared client: connection pooling to the internal services.
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(10.0))
    yield
    await app.state.http.aclose()
    await app.state.redis.aclose()


def create_app(settings: Settings | None = None) -> FastAPI:
    cors = settings.cors_origins if settings else Settings.from_env().cors_origins
    application = FastAPI(
        title="Raddan · API Gateway",
        description="Punto de entrada único: enrutamiento, autenticación y rate limiting.",
        version="0.1.0",
        lifespan=None if settings else lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(cors),
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Cache", "Content-Disposition", "Retry-After"],
    )
    application.include_router(router)

    @application.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "gateway"}

    @application.get("/health/all")
    async def health_all(request: Request) -> dict[str, str]:
        """State of every internal service, for monitoring and the presentation demo."""
        http: httpx.AsyncClient = request.app.state.http
        upstreams: dict[str, str] = request.app.state.settings.upstreams

        async def check(url: str) -> str:
            try:
                return "ok" if (await http.get(f"{url}/health", timeout=2.0)).status_code == 200 else "error"
            except httpx.HTTPError:
                return "caido"

        states = await asyncio.gather(*(check(url) for url in upstreams.values()))
        return {"gateway": "ok", **dict(zip(upstreams, states, strict=True))}

    return application
