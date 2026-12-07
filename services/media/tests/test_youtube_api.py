"""HTTP adapter: parsing, durations and error handling (RF-07)."""

import httpx
import pytest

from app.adapters.youtube_api import HttpYouTubeClient, parse_duration
from app.domain.models import YouTubeUnavailableError

SEARCH = {
    "items": [
        {
            "id": {"videoId": "v1"},
            "snippet": {
                "title": "Ceviche &quot;cl&aacute;sico&quot; &amp; leche de tigre",
                "channelTitle": "Cocina &#39;F&aacute;cil&#39;",
                "thumbnails": {"medium": {"url": "https://i.ytimg.com/v1.jpg"}},
            },
        },
        {"id": {"kind": "youtube#channel"}, "snippet": {}},
    ]
}
VIDEOS = {"items": [{"id": "v1", "contentDetails": {"duration": "PT8M32S"}}]}


def make_client(handler) -> HttpYouTubeClient:
    return HttpYouTubeClient("test-key", httpx.AsyncClient(transport=httpx.MockTransport(handler)))


@pytest.mark.parametrize(
    ("iso", "seconds"),
    [("PT8M32S", 512), ("PT1H2M3S", 3723), ("PT45S", 45), ("P1DT1H", 90000), ("", None), ("P0D", None)],
)
def test_parse_duration(iso: str, seconds: int | None) -> None:
    assert parse_duration(iso) == seconds


async def test_search_parses_results() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=SEARCH if request.url.path.endswith("/search") else VIDEOS)

    results = await make_client(handler).search("ceviche")

    assert len(results) == 1  # the channel result is skipped
    video = results[0]
    assert video.titulo == 'Ceviche "clásico" & leche de tigre'
    assert video.canal == "Cocina 'Fácil'"
    assert video.duracion_segundos == 512
    assert requests[0].url.params["videoEmbeddable"] == "true"
    assert requests[0].url.params["key"] == "test-key"


async def test_empty_search_skips_details_call() -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(200, json={"items": []})

    assert await make_client(handler).search("xyz") == []
    assert len(calls) == 1


async def test_quota_exceeded_means_unavailable() -> None:
    client = make_client(lambda _: httpx.Response(403, json={"error": {"errors": [{"reason": "quotaExceeded"}]}}))
    with pytest.raises(YouTubeUnavailableError):
        await client.search("gatos")


async def test_network_error_means_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no network", request=request)

    with pytest.raises(YouTubeUnavailableError):
        await make_client(handler).search("gatos")


async def test_missing_key_means_unavailable() -> None:
    client = HttpYouTubeClient(None, httpx.AsyncClient())
    with pytest.raises(YouTubeUnavailableError):
        await client.search("gatos")
