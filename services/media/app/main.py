import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis

from app.adapters.page_fetcher import USER_AGENT, PageFetcher
from app.adapters.web_search import BraveSearchClient, WebSearchClient, WikipediaClient
from app.adapters.youtube_api import HttpYouTubeClient
from app.domain.web_service import WebService
from app.domain.youtube_search import YouTubeSearchService
from app.routers import web, youtube


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    redis = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))
    # Wikimedia asks API clients to identify themselves with a descriptive User-Agent.
    http = httpx.AsyncClient(timeout=httpx.Timeout(5.0), headers={"User-Agent": USER_AGENT})
    client = HttpYouTubeClient(os.getenv("YOUTUBE_API_KEY"), http)
    app.state.youtube_search = YouTubeSearchService(client, redis)

    wikipedia = WikipediaClient(http)
    brave_key = os.getenv("BRAVE_API_KEY")
    searcher: WebSearchClient = BraveSearchClient(brave_key, http) if brave_key else wikipedia
    app.state.web = WebService(wikipedia, searcher, PageFetcher(http), redis)
    yield
    await http.aclose()
    await redis.aclose()


app = FastAPI(
    title="Raddan Â· Servicio de medios",
    description="BÃºsqueda de videos y pÃ¡ginas con cachÃ© compartida.",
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
app.include_router(web.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "media"}
