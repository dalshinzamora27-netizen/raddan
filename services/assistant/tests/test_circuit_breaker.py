"""Circuit breaker shared through Redis (spec 007, CA-22.3 to CA-22.5)."""

import pytest
from fakeredis import FakeAsyncRedis
from redis.exceptions import ConnectionError as RedisConnectionError

from app.domain.circuit_breaker import CLOSED, HALF_OPEN, OPEN, CircuitBreaker


class Clock:
    def __init__(self) -> None:
        self.now = 1_800_000_000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def redis() -> FakeAsyncRedis:
    return FakeAsyncRedis()


def make(redis: FakeAsyncRedis, clock: Clock) -> CircuitBreaker:
    return CircuitBreaker(redis, threshold=3, open_seconds=30, clock=clock)


async def test_starts_closed(redis: FakeAsyncRedis, clock: Clock) -> None:
    breaker = make(redis, clock)
    assert await breaker.state() == CLOSED
    assert await breaker.allow()


async def test_opens_after_three_failures(redis: FakeAsyncRedis, clock: Clock) -> None:
    breaker = make(redis, clock)
    for _ in range(2):
        await breaker.record_failure()
    assert await breaker.state() == CLOSED
    await breaker.record_failure()
    assert await breaker.state() == OPEN
    assert not await breaker.allow()


async def test_success_resets_failure_count(redis: FakeAsyncRedis, clock: Clock) -> None:
    breaker = make(redis, clock)
    await breaker.record_failure()
    await breaker.record_failure()
    await breaker.record_success()
    await breaker.record_failure()
    assert await breaker.state() == CLOSED


async def test_half_open_lets_a_single_probe_through(redis: FakeAsyncRedis, clock: Clock) -> None:
    breaker = make(redis, clock)
    for _ in range(3):
        await breaker.record_failure()
    clock.now += 31
    assert await breaker.state() == HALF_OPEN
    assert await breaker.allow()
    assert not await breaker.allow()


async def test_successful_probe_closes(redis: FakeAsyncRedis, clock: Clock) -> None:
    breaker = make(redis, clock)
    for _ in range(3):
        await breaker.record_failure()
    clock.now += 31
    assert await breaker.allow()
    await breaker.record_success()
    assert await breaker.state() == CLOSED
    assert await breaker.allow()


async def test_failed_probe_opens_again(redis: FakeAsyncRedis, clock: Clock) -> None:
    breaker = make(redis, clock)
    for _ in range(3):
        await breaker.record_failure()
    clock.now += 31
    assert await breaker.allow()
    await breaker.record_failure()
    assert await breaker.state() == OPEN
    clock.now += 29
    assert not await breaker.allow()


async def test_state_is_shared_between_replicas(redis: FakeAsyncRedis, clock: Clock) -> None:
    replica_a, replica_b = make(redis, clock), make(redis, clock)
    for _ in range(3):
        await replica_a.record_failure()
    assert not await replica_b.allow()
    clock.now += 31
    assert await replica_a.allow()
    assert not await replica_b.allow()  # only one probe in the whole cluster


class BrokenRedis:
    async def get(self, *_: object) -> None:
        raise RedisConnectionError("down")

    async def set(self, *_: object, **__: object) -> None:
        raise RedisConnectionError("down")

    async def delete(self, *_: object) -> None:
        raise RedisConnectionError("down")

    async def incr(self, *_: object) -> None:
        raise RedisConnectionError("down")


async def test_redis_down_means_no_calls(clock: Clock) -> None:
    breaker = CircuitBreaker(BrokenRedis(), clock=clock)  # type: ignore[arg-type]
    assert not await breaker.allow()
    await breaker.record_failure()  # does not raise
    await breaker.record_success()  # does not raise
