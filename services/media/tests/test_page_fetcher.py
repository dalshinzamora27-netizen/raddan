"""RNF-14, RNF-16, RNF-18: bounded, polite downloads that re-validate every redirect."""

import asyncio

import httpx
import pytest

from app.adapters.page_fetcher import USER_AGENT, PageFetcher
from app.domain.web_models import UnreadablePageError, UnsafeUrlError

HTML = {"content-type": "text/html; charset=utf-8"}


async def public_dns(host: str, port: int) -> list[str]:
    return ["93.184.216.34"]


def fetcher(handler, **kwargs) -> PageFetcher:
    http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return PageFetcher(http, resolver=public_dns, **kwargs)


async def test_downloads_page_with_own_user_agent() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["user-agent"])
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, headers=HTML, content=b"<p>hola</p>")

    url, body, charset = await fetcher(handler).fetch("https://site.example/a")
    assert (url, body, charset) == ("https://site.example/a", b"<p>hola</p>", "utf-8")
    assert seen == [USER_AGENT, USER_AGENT]


async def test_follows_safe_redirects() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/old":
            return httpx.Response(301, headers={"location": "/new"})
        return httpx.Response(200, headers=HTML, content=b"ok")

    url, body, _ = await fetcher(handler).fetch("https://site.example/old")
    assert url == "https://site.example/new"
    assert body == b"ok"


async def test_redirect_to_internal_address_is_blocked() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})

    with pytest.raises(UnsafeUrlError):
        await fetcher(handler).fetch("https://site.example/trap")


async def test_too_many_redirects() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(302, headers={"location": "/loop"})

    with pytest.raises(UnreadablePageError):
        await fetcher(handler).fetch("https://site.example/loop")


async def test_respects_robots_txt() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: RaddanBot\nDisallow: /privado\n")
        return httpx.Response(200, headers=HTML, content=b"ok")

    pages = fetcher(handler)
    with pytest.raises(UnreadablePageError):
        await pages.fetch("https://site.example/privado/1")
    assert (await pages.fetch("https://site.example/publico"))[1] == b"ok"


async def test_rejects_non_html() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, headers={"content-type": "application/pdf"}, content=b"%PDF")

    with pytest.raises(UnreadablePageError):
        await fetcher(handler).fetch("https://site.example/doc.pdf")


async def test_cuts_download_at_size_limit() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, headers=HTML, content=b"a" * 5000)

    _, body, _ = await fetcher(handler, max_bytes=1000).fetch("https://site.example/big")
    assert len(body) == 1000


async def test_slow_page_times_out() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1)
        return httpx.Response(200, headers=HTML, content=b"tarde")

    with pytest.raises(UnreadablePageError):
        await fetcher(handler, timeout=0.05).fetch("https://site.example/slow")


async def test_http_error_status_is_unreadable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404 if request.url.path == "/robots.txt" else 403)

    with pytest.raises(UnreadablePageError):
        await fetcher(handler).fetch("https://site.example/login")
