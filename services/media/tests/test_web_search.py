"""RF-12 and RF-13: Wikipedia and Brave adapters."""

import httpx
import pytest

from app.adapters.web_search import BraveSearchClient, WikipediaClient, plain
from app.domain.web_models import WebUnavailableError


def client_for(payload: dict, status: int = 200, seen: list[httpx.Request] | None = None) -> httpx.AsyncClient:
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(status, json=payload)

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_wikipedia_summary() -> None:
    seen: list[httpx.Request] = []
    payload = {
        "query": {
            "pages": [
                {
                    "title": "Fotosíntesis",
                    "extract": "La fotosíntesis es un proceso.\nOcurre en las plantas.",
                    "fullurl": "https://es.wikipedia.org/wiki/Fotos%C3%ADntesis",
                }
            ]
        }
    }
    summary = await WikipediaClient(client_for(payload, seen=seen)).summary("la fotosíntesis")
    assert summary is not None
    assert summary.titulo == "Fotosíntesis"
    assert summary.extracto == "La fotosíntesis es un proceso. Ocurre en las plantas."
    assert summary.fuente == "Wikipedia"
    assert seen[0].url.params["exsentences"] == "3"  # CA-10.1: at most 3 sentences
    assert seen[0].url.host == "es.wikipedia.org"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"query": {"pages": [{"title": "Lima (desambiguación)", "extract": "x", "pageprops": {"disambiguation": ""}}]}},
        {"query": {"pages": [{"title": "Vacío", "extract": ""}]}},
    ],
)
async def test_wikipedia_summary_not_found(payload: dict) -> None:
    assert await WikipediaClient(client_for(payload)).summary("xyz") is None


async def test_wikipedia_search_results() -> None:
    seen: list[httpx.Request] = []
    payload = {"query": {"search": [{"title": "Cruz del Sur", "snippet": "Empresa de <span>buses</span> &amp; más"}]}}
    results = await WikipediaClient(client_for(payload, seen=seen)).search("buses a lima", 2)
    assert results[0].titulo == "Cruz del Sur"
    assert results[0].url == "https://es.wikipedia.org/wiki/Cruz_del_Sur"
    assert results[0].descripcion == "Empresa de buses & más"
    assert seen[0].url.params["sroffset"] == "5"


async def test_brave_search_results() -> None:
    seen: list[httpx.Request] = []
    payload = {
        "web": {
            "results": [
                {
                    "title": "Horarios <strong>Lima</strong>",
                    "url": "https://buses.example/lima",
                    "description": "Salidas diarias",
                    "meta_url": {"hostname": "buses.example"},
                },
                {"title": "Raro", "url": "javascript:alert(1)", "description": ""},
            ]
        }
    }
    results = await BraveSearchClient("key", client_for(payload, seen=seen)).search("buses lima", 3)
    assert [r.titulo for r in results] == ["Horarios Lima"]
    assert results[0].sitio == "buses.example"
    assert seen[0].headers["x-subscription-token"] == "key"
    assert seen[0].url.params["offset"] == "2"


async def test_provider_error_means_unavailable() -> None:
    with pytest.raises(WebUnavailableError):
        await BraveSearchClient("bad", client_for({}, status=401)).search("x", 1)


def test_plain_removes_tags_and_entities() -> None:
    assert plain("<b>Hola</b>&nbsp; &quot;mundo&quot;") == 'Hola "mundo"'
