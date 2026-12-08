"""Rules first, AI only for what the rules do not understand (spec 007, RF-28)."""

import hashlib
import logging
from typing import Protocol

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.domain.circuit_breaker import CircuitBreaker
from app.domain.intents import UNKNOWN, Intent, IntentParser
from app.domain.normalizer import normalize

logger = logging.getLogger(__name__)

CACHE_TTL_SECONDS = 24 * 60 * 60


class IntentClassifier(Protocol):
    async def classify(self, text: str) -> Intent: ...


class HybridParser:
    def __init__(
        self,
        rules: IntentParser,
        classifier: IntentClassifier | None = None,
        breaker: CircuitBreaker | None = None,
        redis: Redis | None = None,
    ) -> None:
        self._rules = rules
        self._classifier = classifier
        self._breaker = breaker
        self._redis = redis

    @property
    def ai_enabled(self) -> bool:
        return self._classifier is not None and self._breaker is not None and self._redis is not None

    async def ai_state(self) -> str:
        if not self.ai_enabled:
            return "desactivado"
        try:
            return await self._breaker.state()
        except RedisError:
            return "abierto"

    async def parse(self, text: str) -> Intent:
        intent = self._rules.parse(text)
        if intent.intencion != UNKNOWN or not self.ai_enabled:
            return intent  # CA-21.1, CA-22.1

        key = "llm:intent:" + hashlib.sha256(normalize(text).encode()).hexdigest()
        cached = await self._cached(key)
        if cached is not None:
            return cached

        if not await self._breaker.allow():
            return intent
        try:
            result = await self._classifier.classify(text)
        except Exception as error:  # any failure must fall back to the rules (CA-22.2)
            logger.warning("AI interpreter failed: %s", error)
            await self._breaker.record_failure()
            return intent
        await self._breaker.record_success()
        await self._store(key, result)
        return result

    async def _cached(self, key: str) -> Intent | None:
        try:
            raw = await self._redis.get(key)
        except RedisError:
            return None
        return Intent.model_validate_json(raw) if raw else None

    async def _store(self, key: str, intent: Intent) -> None:
        try:
            await self._redis.set(key, intent.model_dump_json(), ex=CACHE_TTL_SECONDS)
        except RedisError:
            pass
