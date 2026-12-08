"""RF-12 to RF-15: web endpoints with cache, through the HTTP API."""

import pytest
from fastapi.testclient import TestClient

from app.domain.query import normalize_query
from app.domain.web_models import Summary, UnreadablePageError, UnsafeUrlError, WebResult, WebUnavailableError
from app.domain.web_service import WebService
from app.main import app

ARTICLE = (
    b"<html><head><title>Arguedas</title></head><body><article>"
    b"<p>Jos\xc3\xa9 Mar\xc3\xada Arguedas fue un escritor, antrop\xc3\xb3logo y traductor peruano.</p>"
    b"<p>Naci\xc3\xb3 en Andahuaylas en 1911 y escribi\xc3\xb3 Los r\xc3\xados profundos.</p>"
    b"</article></body></html>"
)


class FakeWikipedia:
    name = "wikipedia"

    def __init__(self) -> None:
        self.summary_calls = 0
        self.search_calls = 0
        self.fail = False

    async def summary(self, query: str) -> Summary | None:
        self.summary_calls += 1
        if self.fail:
            raise WebUnavailableError("down")
        if "fotosintesis" not in normalize_query(query):
            return None
        return Summary(titulo="Fotosíntesis", extracto="Proceso de las plantas.", url="https://es.wikipedia.org/x")

    async def search(self, query: str, page: int) -> list[WebResult]:
        self.search_calls += 1
        return [
            WebResult(titulo=f"{query} {page}-{i}", url=f"https://s{i}.example/", sitio=f"s{i}.example", descripcion="")
            for i in range(1, 6)
        ]


class FakeFetcher:
    def __init__(self) -> None:
        self.calls = 0

    async def fetch(self, url: str) -> tuple[str, bytes, str | None]:
        self.calls += 1
        if "169.254" in url:
            raise UnsafeUrlError("internal")
        if "login" in url:
            raise UnreadablePageError("login")
        if "video" in url:
            return url, b"<html><body><video></video></body></html>", "utf-8"
        return url, ARTICLE, "utf-8"


@pytest.fixture
def wiki() -> FakeWikipedia:
    return FakeWikipedia()


@pytest.fixture
def pages() -> FakeFetcher:
    return FakeFetcher()


@pytest.fixture
def client(wiki, pages, redis) -> TestClient:
    app.state.web = WebService(wiki, wiki, pages, redis)
    return TestClient(app)


def test_summary_is_cached(client, wiki) -> None:
    first = client.get("/web/summary", params={"q": "Fotosíntesis"})
    second = client.get("/web/summary", params={"q": "la fotosintesis"})
    assert first.status_code == 200
    assert first.json() == {
        "titulo": "Fotosíntesis",
        "extracto": "Proceso de las plantas.",
        "url": "https://es.wikipedia.org/x",
        "fuente": "Wikipedia",
    }
    assert (first.headers["X-Cache"], second.headers["X-Cache"]) == ("MISS", "HIT")
    assert wiki.summary_calls == 1


def test_summary_not_found_is_404_and_cached(client, wiki) -> None:
    first = client.get("/web/summary", params={"q": "asdfgh"})
    second = client.get("/web/summary", params={"q": "asdfgh"})
    assert (first.status_code, second.status_code) == (404, 404)
    assert (first.headers["X-Cache"], second.headers["X-Cache"]) == ("MISS", "HIT")
    assert wiki.summary_calls == 1


def test_summary_provider_down_is_503(client, wiki) -> None:
    wiki.fail = True
    assert client.get("/web/summary", params={"q": "fotosintesis"}).status_code == 503


def test_search_pages_and_cache(client, wiki) -> None:
    first = client.get("/web/search", params={"q": "buses a Lima"})
    body = first.json()
    assert body["pagina"] == 1
    assert body["proveedor"] == "wikipedia"
    assert len(body["resultados"]) == 5
    assert set(body["resultados"][0]) == {"titulo", "url", "sitio", "descripcion"}

    second_page = client.get("/web/search", params={"q": "buses a Lima", "page": 2}).json()
    assert second_page["resultados"][0]["titulo"].endswith("2-1")
    assert client.get("/web/search", params={"q": "Buses a LIMA"}).headers["X-Cache"] == "HIT"
    assert wiki.search_calls == 2


@pytest.mark.parametrize("params", [{"q": "x", "page": 0}, {"q": "x", "page": 11}, {"q": ""}])
def test_search_validates_input(client, params) -> None:
    assert client.get("/web/search", params=params).status_code == 422


def test_read_page_and_cache(client, pages) -> None:
    first = client.get("/web/read", params={"url": "https://es.wikipedia.org/wiki/Arguedas"})
    second = client.get("/web/read", params={"url": "https://es.wikipedia.org/wiki/Arguedas"})
    assert first.status_code == 200
    assert first.json() == {
        "titulo": "Arguedas",
        "url": "https://es.wikipedia.org/wiki/Arguedas",
        "sitio": "es.wikipedia.org",
        "parrafos": [
            "José María Arguedas fue un escritor, antropólogo y traductor peruano.",
            "Nació en Andahuaylas en 1911 y escribió Los ríos profundos.",
        ],
    }
    assert second.headers["X-Cache"] == "HIT"
    assert pages.calls == 1


def test_read_internal_url_is_400(client) -> None:
    assert client.get("/web/read", params={"url": "http://169.254.169.254/latest"}).status_code == 400


@pytest.mark.parametrize("url", ["https://site.example/login", "https://site.example/video"])
def test_unreadable_page_is_422_with_spoken_message(client, url) -> None:
    response = client.get("/web/read", params={"url": url})
    assert response.status_code == 422
    assert response.json()["detail"] == "No puedo leer esa página. Elige otro resultado"
