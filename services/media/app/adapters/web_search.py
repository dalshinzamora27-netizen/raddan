"""Search providers (spec 003, RF-12, RF-13): Wikipedia (summary and keyless search) and Brave Search."""

import html
import re
from typing import Protocol
from urllib.parse import quote, urlsplit

import httpx

from app.domain.web_models import Summary, WebResult, WebUnavailableError

RESULTS_PER_PAGE = 5
WIKIPEDIA_API = "https://es.wikipedia.org/w/api.php"
BRAVE_API = "https://api.search.brave.com/res/v1/web/search"

_TAGS = re.compile(r"<[^>]+>")


def plain(text: str) -> str:
    return " ".join(html.unescape(_TAGS.sub("", text or "")).split())


class WebSearchClient(Protocol):
    name: str

    async def search(self, query: str, page: int) -> list[WebResult]: ...


async def _get_json(http: httpx.AsyncClient, url: str, params: dict, headers: dict | None = None) -> dict:
    try:
        response = await http.get(url, params=params, headers=headers)
    except httpx.HTTPError as error:
        raise WebUnavailableError(str(error)) from error
    if response.status_code != 200:
        raise WebUnavailableError(f"HTTP {response.status_code}")
    return response.json()


class WikipediaClient:
    name = "wikipedia"

    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def summary(self, query: str) -> Summary | None:
        """First 3 sentences of the most relevant article, or None (CA-10.1, CA-10.2)."""
        data = await _get_json(
            self._http,
            WIKIPEDIA_API,
            {
                "action": "query",
                "format": "json",
                "formatversion": "2",
                "generator": "search",
                "gsrsearch": query,
                "gsrlimit": "1",
                "gsrnamespace": "0",
                "prop": "extracts|pageprops|info",
                "exintro": "1",
                "explaintext": "1",
                "exsentences": "3",
                "ppprop": "disambiguation",
                "inprop": "url",
                "redirects": "1",
            },
        )
        pages = data.get("query", {}).get("pages", [])
        if not pages:
            return None
        page = pages[0]
        extract = " ".join((page.get("extract") or "").split())
        if "disambiguation" in page.get("pageprops", {}) or not extract:
            return None
        return Summary(titulo=page["title"], extracto=extract, url=page.get("fullurl") or self._url(page["title"]))

    async def search(self, query: str, page: int) -> list[WebResult]:
        data = await _get_json(
            self._http,
            WIKIPEDIA_API,
            {
                "action": "query",
                "format": "json",
                "formatversion": "2",
                "list": "search",
                "srsearch": query,
                "srlimit": str(RESULTS_PER_PAGE),
                "sroffset": str((page - 1) * RESULTS_PER_PAGE),
                "srprop": "snippet",
            },
        )
        return [
            WebResult(
                titulo=item["title"],
                url=self._url(item["title"]),
                sitio="es.wikipedia.org",
                descripcion=plain(item.get("snippet", "")),
            )
            for item in data.get("query", {}).get("search", [])
        ]

    @staticmethod
    def _url(title: str) -> str:
        return f"https://es.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}"


class BraveSearchClient:
    name = "brave"

    def __init__(self, api_key: str, http: httpx.AsyncClient) -> None:
        self._api_key = api_key
        self._http = http

    async def search(self, query: str, page: int) -> list[WebResult]:
        data = await _get_json(
            self._http,
            BRAVE_API,
            {"q": query, "count": RESULTS_PER_PAGE, "offset": page - 1, "search_lang": "es", "safesearch": "moderate"},
            headers={"X-Subscription-Token": self._api_key, "Accept": "application/json"},
        )
        results = []
        for item in data.get("web", {}).get("results", []):
            url = item.get("url", "")
            if not url.startswith(("http://", "https://")):
                continue
            results.append(
                WebResult(
                    titulo=plain(item.get("title", "")),
                    url=url,
                    sitio=(item.get("meta_url") or {}).get("hostname") or urlsplit(url).hostname or "",
                    descripcion=plain(item.get("description", "")),
                )
            )
        return results
