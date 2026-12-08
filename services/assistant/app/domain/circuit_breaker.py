"""Circuit breaker shared by every replica through Redis (spec 007, HU-22).

States:
- cerrado: calls go through; failures are counted inside a time window.
- abierto: after `threshold` failures, no calls until `open_seconds` pass.
- medio_abierto: once that time passes, a single probe call is let through.
  Success closes the circuit; failure opens it again.
"""

import time
from collections.abc import Callable

from redis.asyncio import Redis
from redis.exceptions import RedisError

CLOSED = "cerrado"
OPEN = "abierto"
HALF_OPEN = "medio_abierto"


class CircuitBreaker:
    def __init__(
        self,
        redis: Redis,
        name: str = "llm",
        threshold: int = 3,
        window_seconds: int = 60,
        open_seconds: int = 30,
        probe_seconds: int = 10,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._redis = redis
        self._failures = f"cb:{name}:failures"
        self._open_until = f"cb:{name}:open_until"
        self._probe = f"cb:{name}:probe"
        self._threshold = threshold
        self._window = window_seconds
        self._open_seconds = open_seconds
        self._probe_seconds = probe_seconds
        self._clock = clock

    async def state(self) -> str:
        raw = await self._redis.get(self._open_until)
        if raw is None:
            return CLOSED
        return OPEN if self._clock() < float(raw) else HALF_OPEN

    async def allow(self) -> bool:
        """True if this call may reach the external service. Redis down means no (CA-22.5)."""
        try:
            current = await self.state()
            if current == CLOSED:
                return True
            if current == OPEN:
                return False
            # Half-open: only whoever takes the probe lock gets through, on any replica.
            return bool(await self._redis.set(self._probe, "1", nx=True, ex=self._probe_seconds))
        except RedisError:
            return False

    async def record_success(self) -> None:
        try:
            await self._redis.delete(self._failures, self._open_until, self._probe)
        except RedisError:
            pass

    async def record_failure(self) -> None:
        try:
            if await self._redis.get(self._open_until) is not None:
                # A failed probe (or a late failure while open): open again for the full period.
                await self._open()
                return
            failures = await self._redis.incr(self._failures)
            if failures == 1:
                await self._redis.expire(self._failures, self._window)
            if failures >= self._threshold:
                await self._open()
        except RedisError:
            pass

    async def _open(self) -> None:
        until = self._clock() + self._open_seconds
        # The key outlives the open period so the half-open state can be detected afterwards.
        await self._redis.set(self._open_until, str(until), ex=self._open_seconds * 20)
        await self._redis.delete(self._failures, self._probe)
