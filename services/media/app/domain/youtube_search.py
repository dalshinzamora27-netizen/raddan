"""YouTube search with shared cache, stale fallback and per-client quota (spec 002)."""

import json
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Protocol

from redis.asyncio import Redis

from app.domain.models import (
    CacheStatus,
    ClientQuotaExceededError,
    Video,
    YouTubeUnavailableError,
)
from app.domain.query import normalize_query

FRESH_SECONDS = 24 * 3600  # RF-08: results are valid for 24 h
KEEP_SECONDS = 7 * 24 * 3600  # kept longer only as a fallback (RNF-11)
DAILY_UNCACHED_LIMIT = 20  # RNF-12


class YouTubeClient(Protocol):
    async def search(self, query: str) -> list[Video]: ...


class YouTubeSearchService:
    def __init__(
        self,
        client: YouTubeClient,
        redis: Redis,
        clock: Callable[[], float] = time.time,
        daily_limit: int = DAILY_UNCACHED_LIMIT,
    ) -> None:
        self._client = client
        self._redis = redis
        self._clock = clock
        self._daily_limit = daily_limit

    async def search(self, query: str, client_id: str) -> tuple[list[Video], CacheStatus]:
        key = f"yt:search:{normalize_query(query)}"
        cached = await self._read(key)
        if cached and self._clock() - cached[0] < FRESH_SECONDS:
            return cached[1], "HIT"

        if not await self._consume_quota(client_id):
            if cached:
                return cached[1], "STALE"
            raise ClientQuotaExceededError

        try:
            results = await self._client.search(query)
        except YouTubeUnavailableError:
            if cached:
                return cached[1], "STALE"
            raise

        await self._write(key, results)
        return results, "MISS"

    async def _read(self, key: str) -> tuple[float, list[Video]] | None:
        raw = await self._redis.get(key)
        if raw is None:
            return None
        data = json.loads(raw)
        return data["stored_at"], [Video(**item) for item in data["results"]]

    async def _write(self, key: str, results: list[Video]) -> None:
        payload = {"stored_at": self._clock(), "results": [v.model_dump() for v in results]}
        await self._redis.set(key, json.dumps(payload), ex=KEEP_SECONDS)

    async def _consume_quota(self, client_id: str) -> bool:
        day = datetime.fromtimestamp(self._clock(), UTC).strftime("%Y%m%d")
        key = f"yt:quota:{client_id}:{day}"
        used = await self._redis.incr(key)
        if used == 1:
            await self._redis.expire(key, 24 * 3600)
        return used <= self._daily_limit
