import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis

from app.adapters.youtube_api import HttpYouTubeClient
from app.domain.youtube_search import YouTubeSearchService
from app.routers import youtube


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    redis = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))
    http = httpx.AsyncClient(timeout=httpx.Timeout(5.0))
    client = HttpYouTubeClient(os.getenv("YOUTUBE_API_KEY"), http)
    app.state.youtube_search = YouTubeSearchService(client, redis)
    yield
    await http.aclose()
    await redis.aclose()


app = FastAPI(
    title="Raddan · Servicio de medios",
    description="Búsqueda de videos y páginas con caché compartida.",
    version="0.1.0",
    lifespan=lifespan,
)

_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in _origins if origin.strip()],
    allow_methods=["GET"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["X-Cache"],
)

app.include_router(youtube.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "media"}
