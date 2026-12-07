"""HTTP adapter for the YouTube Data API v3 (spec 002, RF-07)."""

import html
import re

import httpx

from app.domain.models import Video, YouTubeUnavailableError

API_URL = "https://www.googleapis.com/youtube/v3"
MAX_RESULTS = 5

_DURATION = re.compile(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$")


def parse_duration(iso: str) -> int | None:
    """ISO 8601 duration (PT1H2M3S) to seconds. Live streams report P0D: no duration."""
    match = _DURATION.match(iso or "")
    if not match:
        return None
    days, hours, minutes, seconds = (int(g) if g else 0 for g in match.groups())
    total = ((days * 24 + hours) * 60 + minutes) * 60 + seconds
    return total or None


class HttpYouTubeClient:
    def __init__(self, api_key: str | None, http: httpx.AsyncClient) -> None:
        self._api_key = api_key
        self._http = http

    async def search(self, query: str) -> list[Video]:
        if not self._api_key:
            raise YouTubeUnavailableError("YOUTUBE_API_KEY is not configured")

        search = await self._get(
            "/search",
            {
                "part": "snippet",
                "q": query,
                "type": "video",
                "videoEmbeddable": "true",
                "maxResults": MAX_RESULTS,
                "regionCode": "PE",
                "relevanceLanguage": "es",
                "safeSearch": "moderate",
            },
        )
        items = [item for item in search.get("items", []) if item.get("id", {}).get("videoId")]
        if not items:
            return []

        ids = [item["id"]["videoId"] for item in items]
        details = await self._get("/videos", {"part": "contentDetails", "id": ",".join(ids)})
        durations = {
            d["id"]: parse_duration(d.get("contentDetails", {}).get("duration", ""))
            for d in details.get("items", [])
        }

        return [
            Video(
                id=item["id"]["videoId"],
                titulo=html.unescape(item["snippet"]["title"]),
                canal=html.unescape(item["snippet"]["channelTitle"]),
                miniatura=item["snippet"]["thumbnails"].get("medium", {}).get("url", ""),
                duracion_segundos=durations.get(item["id"]["videoId"]),
            )
            for item in items
        ]

    async def _get(self, path: str, params: dict[str, str | int]) -> dict:
        try:
            response = await self._http.get(f"{API_URL}{path}", params={**params, "key": self._api_key})
        except httpx.HTTPError as error:
            raise YouTubeUnavailableError(str(error)) from error
        if response.status_code != 200:
            # 403 quotaExceeded, 400 bad key, 5xx: for the user, all mean "YouTube is unavailable".
            raise YouTubeUnavailableError(f"YouTube API HTTP {response.status_code}")
        return response.json()
