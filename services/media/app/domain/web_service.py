"""Web summary, search and reader mode with shared cache (spec 003, RF-12 to RF-15)."""

import hashlib
import json
from typing import Literal, Protocol
from urllib.parse import urlsplit

from redis.asyncio import Redis

from app.domain.extract import extract_main_text
from app.domain.query import normalize_query
from app.domain.web_models import Page, Summary, UnreadablePageError, WebResult

SUMMARY_TTL = 24 * 3600
SEARCH_TTL = 24 * 3600
PAGE_TTL = 6 * 3600

Status = Literal["HIT", "MISS"]


class SummaryClient(Protocol):
    async def summary(self, query: str) -> Summary | None: ...


class SearchClient(Protocol):
    name: str

    async def search(self, query: str, page: int) -> list[WebResult]: ...


class Fetcher(Protocol):
    async def fetch(self, url: str) -> tuple[str, bytes, str | None]: ...


class WebService:
    def __init__(self, summaries: SummaryClient, searcher: SearchClient, fetcher: Fetcher, redis: Redis) -> None:
        self._summaries = summaries
        self._searcher = searcher
        self._fetcher = fetcher
        self._redis = redis

    @property
    def provider(self) -> str:
        return self._searcher.name

    async def summary(self, query: str) -> tuple[Summary | None, Status]:
        key = f"web:summary:{normalize_query(query)}"
        raw = await self._redis.get(key)
        if raw is not None:
            data = json.loads(raw)
            return (Summary(**data) if data else None), "HIT"
        result = await self._summaries.summary(query)
        # "Not found" is cached too, so the same question does not hit Wikipedia again.
        await self._redis.set(key, json.dumps(result.model_dump() if result else None), ex=SUMMARY_TTL)
        return result, "MISS"

    async def search(self, query: str, page: int) -> tuple[list[WebResult], Status]:
        key = f"web:search:{self._searcher.name}:{normalize_query(query)}:{page}"
        raw = await self._redis.get(key)
        if raw is not None:
            return [WebResult(**item) for item in json.loads(raw)], "HIT"
        results = await self._searcher.search(query, page)
        await self._redis.set(key, json.dumps([r.model_dump() for r in results]), ex=SEARCH_TTL)
        return results, "MISS"

    async def read(self, url: str) -> tuple[Page, Status]:
        key = f"web:page:{hashlib.sha256(url.encode()).hexdigest()}"
        raw = await self._redis.get(key)
        if raw is not None:
            return Page(**json.loads(raw)), "HIT"

        final_url, body, charset = await self._fetcher.fetch(url)
        title, paragraphs = extract_main_text(body, charset)
        if not paragraphs:
            raise UnreadablePageError("La página no tiene texto que se pueda leer")
        site = urlsplit(final_url).hostname or ""
        page = Page(titulo=title or site, url=final_url, sitio=site, parrafos=paragraphs)
        await self._redis.set(key, page.model_dump_json(), ex=PAGE_TTL)
        return page, "MISS"
