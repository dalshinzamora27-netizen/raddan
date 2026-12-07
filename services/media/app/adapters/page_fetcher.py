"""Polite, bounded page downloader for reader mode (spec 003, RNF-14, RNF-16, RNF-18)."""

import asyncio
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from app.domain.url_safety import Resolver, system_resolver, validate_url
from app.domain.web_models import UnreadablePageError

USER_AGENT = "RaddanBot/1.0 (+https://github.com/dalshinzamora27-netizen/raddan)"
ROBOTS_AGENT = "RaddanBot"
TIMEOUT_SECONDS = 5.0
MAX_BYTES = 2 * 1024 * 1024
MAX_ROBOTS_BYTES = 256 * 1024
MAX_REDIRECTS = 3
_ROBOTS_CACHE_SIZE = 256


class PageFetcher:
    def __init__(
        self,
        http: httpx.AsyncClient,
        resolver: Resolver = system_resolver,
        timeout: float = TIMEOUT_SECONDS,
        max_bytes: int = MAX_BYTES,
    ) -> None:
        self._http = http
        self._resolver = resolver
        self._timeout = timeout
        self._max_bytes = max_bytes
        self._robots: dict[str, RobotFileParser | None] = {}

    async def fetch(self, url: str) -> tuple[str, bytes, str | None]:
        """Return (final URL, body cut at max_bytes, charset from the headers)."""
        try:
            async with asyncio.timeout(self._timeout):
                return await self._fetch(url)
        except TimeoutError as error:
            raise UnreadablePageError("La página tardó demasiado") from error
        except httpx.HTTPError as error:
            raise UnreadablePageError("No se pudo descargar la página") from error

    async def _fetch(self, url: str) -> tuple[str, bytes, str | None]:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            # Every hop is validated again: a public page must not redirect to an internal address.
            await validate_url(current, self._resolver)
            if not await self._allowed_by_robots(current):
                raise UnreadablePageError("El sitio no permite que Raddan lea esta página")

            headers = {"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"}
            async with self._http.stream("GET", current, headers=headers, follow_redirects=False) as response:
                if response.is_redirect and "location" in response.headers:
                    current = urljoin(current, response.headers["location"])
                    continue
                if response.status_code != 200:
                    raise UnreadablePageError(f"HTTP {response.status_code}")
                content_type = response.headers.get("content-type", "").lower()
                if "html" not in content_type:
                    raise UnreadablePageError("No es una página web")
                body = await self._read_limited(response, self._max_bytes)
                return current, body, response.charset_encoding
        raise UnreadablePageError("Demasiadas redirecciones")

    @staticmethod
    async def _read_limited(response: httpx.Response, limit: int) -> bytes:
        body = bytearray()
        async for chunk in response.aiter_bytes():
            body += chunk
            if len(body) >= limit:
                break  # RNF-16: stop downloading at the limit
        return bytes(body[:limit])

    async def _allowed_by_robots(self, url: str) -> bool:
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        if origin not in self._robots:
            if len(self._robots) >= _ROBOTS_CACHE_SIZE:
                self._robots.pop(next(iter(self._robots)))
            self._robots[origin] = await self._load_robots(origin)
        parser = self._robots[origin]
        return parser is None or parser.can_fetch(ROBOTS_AGENT, url)

    async def _load_robots(self, origin: str) -> RobotFileParser | None:
        """None means "no rules": robots.txt is missing or unreachable."""
        try:
            async with self._http.stream(
                "GET", f"{origin}/robots.txt", headers={"User-Agent": USER_AGENT}, follow_redirects=False
            ) as response:
                if response.status_code != 200:
                    return None
                raw = await self._read_limited(response, MAX_ROBOTS_BYTES)
        except httpx.HTTPError:
            return None
        parser = RobotFileParser()
        parser.parse(raw.decode("utf-8", errors="replace").splitlines())
        return parser
