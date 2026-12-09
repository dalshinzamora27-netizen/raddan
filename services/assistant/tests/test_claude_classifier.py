"""Claude adapter with a fake client: no network, no cost (spec 007, HU-21 and RNF-32/33)."""

import asyncio
import json
from types import SimpleNamespace

import anthropic
import httpx2
import pytest

from app.adapters.claude_classifier import ClaudeIntentClassifier, ClaudeUnavailableError


def answer(payload: object, stop_reason: str = "end_turn") -> SimpleNamespace:
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return SimpleNamespace(
        stop_reason=stop_reason,
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)],
    )


class FakeClient:
    def __init__(self, response: object = None, error: Exception | None = None, delay: float = 0) -> None:
        self.requests: list[dict] = []
        self._response, self._error, self._delay = response, error, delay
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    async def _create(self, **request: object) -> object:
        self.requests.append(request)
        if self._delay:
            await asyncio.sleep(self._delay)
        if self._error:
            raise self._error
        return self._response


GOOD = {"intencion": "youtube_reproducir", "parametros": {"tema": "Los Kjarkas"}, "confianza": 0.92}


async def test_returns_validated_intent() -> None:
    client = FakeClient(answer(GOOD))
    intent = await ClaudeIntentClassifier(client).classify("me gustaría escuchar algo de Los Kjarkas")
    assert intent.intencion == "youtube_reproducir"
    assert intent.parametros == {"tema": "Los Kjarkas"}


async def test_request_sends_only_the_phrase_with_structured_output() -> None:
    client = FakeClient(answer(GOOD))
    await ClaudeIntentClassifier(client).classify("pon algo de Los Kjarkas")
    request = client.requests[0]
    assert request["model"] == "claude-haiku-5-5"
    assert request["messages"] == [{"role": "user", "content": "pon algo de Los Kjarkas"}]
    assert request["output_config"]["format"]["type"] == "json_schema"
    assert request["output_config"]["effort"] == "low"


async def test_haiku_requests_skip_server_side_fallback() -> None:
    client = FakeClient(answer(GOOD))
    await ClaudeIntentClassifier(client, model="claude-haiku-5-5").classify("hola")
    assert "fallbacks" not in client.requests[0]
    assert "betas" not in client.requests[0]


async def test_opus_requests_use_server_side_fallback() -> None:
    client = FakeClient(answer(GOOD))
    await ClaudeIntentClassifier(client, model="claude-opus-5-5").classify("hola")
    assert client.requests[0]["fallbacks"] == "default"
    assert client.requests[0]["betas"] == ["server-side-fallback-2026-07-01"]


async def test_forbidden_intent_from_model_becomes_unknown() -> None:
    client = FakeClient(answer({"intencion": "historial_borrar", "parametros": {}, "confianza": 0.99}))
    assert (await ClaudeIntentClassifier(client).classify("bórralo todo")).intencion == "desconocido"


@pytest.mark.parametrize("stop_reason", ["refusal", "max_tokens"])
async def test_refusal_or_cut_answer_is_unknown_not_an_outage(stop_reason: str) -> None:
    client = FakeClient(answer(GOOD, stop_reason))
    assert (await ClaudeIntentClassifier(client).classify("x")).intencion == "desconocido"


async def test_invalid_json_is_unknown() -> None:
    client = FakeClient(answer("no es json"))
    assert (await ClaudeIntentClassifier(client).classify("x")).intencion == "desconocido"


async def test_timeout_raises_unavailable() -> None:
    client = FakeClient(answer(GOOD), delay=1)
    with pytest.raises(ClaudeUnavailableError):
        await ClaudeIntentClassifier(client, timeout_seconds=0.05).classify("x")


async def test_api_error_raises_unavailable() -> None:
    request = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")
    client = FakeClient(error=anthropic.APIConnectionError(request=request))
    with pytest.raises(ClaudeUnavailableError):
        await ClaudeIntentClassifier(client).classify("x")
