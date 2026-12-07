"""Cache (RF-08), stale fallback (RNF-11) and per-client quota (RNF-12)."""

import pytest

from app.domain.models import ClientQuotaExceededError, YouTubeUnavailableError
from app.domain.youtube_search import FRESH_SECONDS, YouTubeSearchService


@pytest.fixture
def service(youtube, redis, clock) -> YouTubeSearchService:
    return YouTubeSearchService(youtube, redis, clock=clock, daily_limit=3)


async def test_first_search_is_a_miss_and_second_a_hit(service, youtube) -> None:
    _, first = await service.search("cocina peruana", "u1")
    results, second = await service.search("cocina peruana", "u1")

    assert (first, second) == ("MISS", "HIT")
    assert len(results) == 5
    assert youtube.calls == ["cocina peruana"]


async def test_cache_is_shared_between_users_and_phrasings(service, youtube) -> None:
    await service.search("cocina peruana", "u1")
    _, status = await service.search("Videos de Cocina Peruana", "u2")

    assert status == "HIT"
    assert len(youtube.calls) == 1


async def test_after_24_hours_youtube_is_asked_again(service, youtube, clock) -> None:
    await service.search("gatos", "u1")
    clock.now += FRESH_SECONDS + 1
    _, status = await service.search("gatos", "u1")

    assert status == "MISS"
    assert len(youtube.calls) == 2


async def test_expired_cache_is_served_when_youtube_fails(service, youtube, clock) -> None:
    await service.search("gatos", "u1")
    clock.now += FRESH_SECONDS + 1
    youtube.fail = True

    results, status = await service.search("gatos", "u1")
    assert status == "STALE"
    assert len(results) == 5


async def test_youtube_failure_without_cache_raises(service, youtube) -> None:
    youtube.fail = True
    with pytest.raises(YouTubeUnavailableError):
        await service.search("gatos", "u1")


async def test_quota_limits_uncached_searches_per_client(service) -> None:
    for topic in ("a", "b", "c"):
        await service.search(topic, "u1")
    with pytest.raises(ClientQuotaExceededError):
        await service.search("d", "u1")


async def test_quota_is_per_client(service) -> None:
    for topic in ("a", "b", "c"):
        await service.search(topic, "u1")
    _, status = await service.search("d", "u2")
    assert status == "MISS"


async def test_cached_searches_do_not_consume_quota(service) -> None:
    for _ in range(10):
        await service.search("gatos", "u1")
    _, status = await service.search("perros", "u1")
    assert status == "MISS"


async def test_quota_exceeded_serves_expired_cache_if_available(service, clock) -> None:
    await service.search("gatos", "u1")
    clock.now += FRESH_SECONDS + 1  # a new day: the quota starts again
    for topic in ("b", "c", "d"):
        await service.search(topic, "u1")

    _, status = await service.search("gatos", "u1")
    assert status == "STALE"
