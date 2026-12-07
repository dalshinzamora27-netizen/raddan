import pytest
from fakeredis import FakeAsyncRedis

from app.domain.models import Video, YouTubeUnavailableError


class FakeYouTubeClient:
    """Counts calls and can be told to fail, to test cache and fallback behavior."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.fail = False

    async def search(self, query: str) -> list[Video]:
        self.calls.append(query)
        if self.fail:
            raise YouTubeUnavailableError("simulated failure")
        return [
            Video(id=f"id{i}", titulo=f"{query} {i}", canal="Canal", miniatura="https://img", duracion_segundos=60)
            for i in range(1, 6)
        ]


class Clock:
    def __init__(self, now: float = 1_800_000_000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def youtube() -> FakeYouTubeClient:
    return FakeYouTubeClient()


@pytest.fixture
def redis() -> FakeAsyncRedis:
    return FakeAsyncRedis()


@pytest.fixture
def clock() -> Clock:
    return Clock()
