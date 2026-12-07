"""Rule-based intent parser (spec 001, HU-04 and HU-05)."""

import re
from collections.abc import Callable
from dataclasses import dataclass, field

from app.domain.intents import Intent
from app.domain.normalizer import normalize

ParamExtractor = Callable[[re.Match[str]], dict[str, str | int]]


@dataclass(frozen=True)
class Rule:
    intent: str
    patterns: tuple[str, ...]
    extract: ParamExtractor | None = None
    compiled: tuple[re.Pattern[str], ...] = field(init=False)

    def __post_init__(self) -> None:
        object.__setattr__(self, "compiled", tuple(re.compile(p) for p in self.patterns))

    def match(self, text: str) -> re.Match[str] | None:
        for pattern in self.compiled:
            if found := pattern.search(text):
                return found
        return None


def _speech_rate(found: re.Match[str]) -> dict[str, str | int]:
    slower = re.search(r"despacio|lento", found.group(0))
    return {"direccion": "bajar" if slower else "subir"}


# Order matters: the first matching rule wins.
SYSTEM_RULES: tuple[Rule, ...] = (
    Rule("ayuda", (r"\bayuda(me)?\b", r"\bque (puedes|sabes) hacer\b", r"\bcomandos\b")),
    Rule("repetir", (r"\brepite(lo)?\b", r"\brepetir\b", r"\bque dijiste\b")),
    Rule(
        "velocidad_voz",
        (r"\bmas (despacio|lento|rapido)\b", r"\bhabla (despacio|lento|rapido)\b"),
        _speech_rate,
    ),
    Rule("reanudar_escucha", (r"\bdespierta\b", r"\bvuelve a escuchar(me)?\b")),
    Rule("pausar_escucha", (r"\bsilencio\b", r"\bdeja de escuchar(me)?\b", r"\bduermete\b")),
    Rule("cancelar", (r"\bcancela(r)?\b", r"\bdetente\b", r"\bbasta\b")),
)


class RuleParser:
    """Implements IntentParser using ordered regex rules over normalized text."""

    def __init__(self, rules: tuple[Rule, ...] = SYSTEM_RULES) -> None:
        self._rules = rules

    def parse(self, text: str) -> Intent:
        normalized = normalize(text)
        for rule in self._rules:
            if found := rule.match(normalized):
                params = rule.extract(found) if rule.extract else {}
                return Intent(intencion=rule.intent, parametros=params, confianza=1.0)
        return Intent.unknown()
