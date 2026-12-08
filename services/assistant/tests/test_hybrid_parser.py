"""Rules first, AI as a fallback with cache and circuit breaker (spec 007, HU-21 and HU-22)."""

import pytest
from fakeredis import FakeAsyncRedis

from app.domain.circuit_breaker import CLOSED, OPEN, CircuitBreaker
from app.domain.hybrid_parser import HybridParser
from app.domain.intents import Intent
from app.domain.rule_parser import RuleParser

AI_INTENT = Intent(intencion="youtube_reproducir", parametros={"tema": "Los Kjarkas"}, confianza=0.9)


class FakeClassifier:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.fail = False

    async def classify(self, text: str) -> Intent:
        self.calls.append(text)
        if self.fail:
            raise RuntimeError("simulated outage")
        return AI_INTENT


@pytest.fixture
def redis() -> FakeAsyncRedis:
    return FakeAsyncRedis()


@pytest.fixture
def classifier() -> FakeClassifier:
    return FakeClassifier()


@pytest.fixture
def parser(redis: FakeAsyncRedis, classifier: FakeClassifier) -> HybridParser:
    return HybridParser(RuleParser(), classifier, CircuitBreaker(redis), redis)


async def test_rules_answer_without_calling_ai(parser: HybridParser, classifier: FakeClassifier) -> None:
    intent = await parser.parse("Raddan, pausa el video")
    assert intent.intencion == "video_pausar"
    assert classifier.calls == []  # CA-21.1


async def test_unknown_phrase_goes_to_ai(parser: HybridParser, classifier: FakeClassifier) -> None:
    intent = await parser.parse("me gustaría escuchar algo de Los Kjarkas")
    assert intent == AI_INTENT  # CA-21.2
    assert classifier.calls == ["me gustaría escuchar algo de Los Kjarkas"]


async def test_same_phrase_is_cached(parser: HybridParser, classifier: FakeClassifier) -> None:
    await parser.parse("me gustaría escuchar algo de Los Kjarkas")
    again = await parser.parse("Me gustaria escuchar algo de los Kjarkas")
    assert again == AI_INTENT
    assert len(classifier.calls) == 1  # CA-21.5


async def test_cache_entry_expires_in_24_hours(parser: HybridParser, redis: FakeAsyncRedis) -> None:
    await parser.parse("me gustaría escuchar algo de Los Kjarkas")
    [key] = await redis.keys("llm:intent:*")
    assert 0 < await redis.ttl(key) <= 24 * 60 * 60


async def test_without_ai_rules_only(classifier: FakeClassifier) -> None:
    parser = HybridParser(RuleParser())
    assert (await parser.parse("me gustaría escuchar algo")).intencion == "desconocido"  # CA-22.1
    assert await parser.ai_state() == "desactivado"


async def test_ai_failure_falls_back_to_rules(parser: HybridParser, classifier: FakeClassifier) -> None:
    classifier.fail = True
    assert (await parser.parse("frase rara")).intencion == "desconocido"  # CA-22.2


async def test_failures_are_not_cached(parser: HybridParser, classifier: FakeClassifier) -> None:
    classifier.fail = True
    await parser.parse("frase rara")
    classifier.fail = False
    assert await parser.parse("frase rara") == AI_INTENT


async def test_three_failures_open_the_circuit(parser: HybridParser, classifier: FakeClassifier) -> None:
    classifier.fail = True
    for phrase in ("uno raro", "dos raro", "tres raro"):
        await parser.parse(phrase)
    assert await parser.ai_state() == OPEN
    classifier.fail = False
    assert (await parser.parse("cuatro raro")).intencion == "desconocido"  # CA-22.3
    assert len(classifier.calls) == 3


async def test_health_state_starts_closed(parser: HybridParser) -> None:
    assert await parser.ai_state() == CLOSED
