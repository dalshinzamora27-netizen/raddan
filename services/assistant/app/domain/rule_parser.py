"""Rule-based intent parser (spec 001 HU-04/HU-05, spec 002 HU-06 to HU-09)."""

import re

from app.domain.intents import Intent
from app.domain.normalizer import normalize
from app.domain.rule_parser_base import Rule
from app.domain.user_rules import USER_RULES
from app.domain.web_rules import GENERIC_SEARCH_RULES, QUESTION_RULES, READING_RULES
from app.domain.youtube_rules import CONTROL_RULES, PLAY_RULES, SEARCH_RULES


def _speech_rate(found: re.Match[str]) -> dict[str, str | int]:
    slower = re.search(r"despacio|lento", found.group(0))
    return {"direccion": "bajar" if slower else "subir"}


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
    Rule("hora", (r"\bque hora (es|son)\b", r"\b(dime|dame) la hora\b")),
    Rule("fecha", (r"\bque (dia|fecha) es\b", r"\b(dime|dame) la fecha\b")),
    # Spec 008, HU-26. Volume and text-size rules come earlier, so "sube el volumen" keeps its meaning.
    Rule(
        "desplazar",
        (
            r"\bmas (abajo|arriba)\b",
            r"\b(baja|sube)r?\s+(?:la\s+)?(?:pagina|pantalla)\b",
            r"\b(?:desplazate|deslizate|desliza|muevete|ve|anda|baja|sube)\s+(?:hacia\s+|para\s+)?(abajo|arriba)\b",
            r"^(baja|sube)(?:\s+un\s+poco)?$",
        ),
        lambda found: {"direccion": "bajar" if re.search(r"abajo|baja", found.group(0)) else "subir"},
    ),
)

# Order matters: the first matching rule wins (see specs/002-youtube/plan.md, section 3,
# and specs/003-busqueda-web/plan.md, section 3).
ALL_RULES: tuple[Rule, ...] = (
    USER_RULES
    + READING_RULES
    + SEARCH_RULES
    + SYSTEM_RULES
    + QUESTION_RULES
    + CONTROL_RULES
    + PLAY_RULES
    + GENERIC_SEARCH_RULES
)


class RuleParser:
    """Implements IntentParser using ordered regex rules over normalized text."""

    def __init__(self, rules: tuple[Rule, ...] = ALL_RULES) -> None:
        self._rules = rules

    def parse(self, text: str) -> Intent:
        normalized = normalize(text)
        for rule in self._rules:
            if found := rule.match(normalized):
                params = rule.extract(found) if rule.extract else {}
                return Intent(intencion=rule.intent, parametros=params, confianza=1.0)
        return Intent.unknown()
