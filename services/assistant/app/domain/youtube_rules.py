"""YouTube intents (spec 002, HU-06 to HU-09). Patterns run over normalized text."""

import re

from app.domain.numbers import ORDINAL_OR_CARDINAL, to_int
from app.domain.rule_parser_base import Rule

DEFAULT_SEEK_SECONDS = 10
_N = rf"(?P<n>\d+|{ORDINAL_OR_CARDINAL})"


def _topic(found: re.Match[str]) -> dict[str, str | int]:
    topic = re.sub(r"^(?:videos?\s+)?(?:de|del|sobre)\s+", "", found.group("tema").strip())
    return {"tema": topic}


def _index(found: re.Match[str]) -> dict[str, str | int]:
    return {"indice": to_int(found.group("n")) or 1}


def _seconds(found: re.Match[str]) -> dict[str, str | int]:
    amount = to_int(found.group("n"))
    unit = found.group("unidad") or ""
    if amount is None:
        return {"segundos": 60 if unit.startswith("minuto") else DEFAULT_SEEK_SECONDS}
    return {"segundos": amount * 60 if unit.startswith("minuto") else amount}


def _fullscreen(found: re.Match[str]) -> dict[str, str | int]:
    leaving = re.search(r"\b(sal|salir|salte|quita|cierra)\b", found.string)
    return {"accion": "salir" if leaving else "entrar"}


_SEEK_TAIL = rf"(?:\s+{_N})?(?:\s+(?P<unidad>segundos?|minutos?))?"

# Goes before the system rules: "busca videos de ayuda" must not trigger "ayuda".
SEARCH_RULES: tuple[Rule, ...] = (
    Rule(
        "youtube_buscar",
        (
            r"^busca(?:r|me)?\s+(?:videos?|en youtube)\s+(?P<tema>.+)$",
            r"^(?:quiero ver|muestrame|ensename)\s+(?P<tema>.+)$",
            r"^pon(?:me)?\s+videos?\s+(?P<tema>(?:de|del|sobre)\s+.+)$",
        ),
        _topic,
    ),
)

CONTROL_RULES: tuple[Rule, ...] = (
    Rule("video_pantalla_completa", (r"\bpantalla completa\b",), _fullscreen),
    Rule("video_cerrar", (r"\b(?:cierra|quita)\s+(?:el\s+)?video\b",)),
    Rule(
        "video_info",
        (r"\bque (?:estoy viendo|esta sonando|video es este)\b", r"\bcomo se llama (?:este|el) video\b"),
    ),
    Rule("video_pausar", (r"\bpausa(?:r|lo)?\b", r"\b(?:deten|para)\s+(?:el\s+)?video\b")),
    Rule("video_reanudar", (r"^(?:continua|sigue|reanuda|play|dale play)\b",)),
    Rule("video_volumen_subir", (r"\bsube\s+(?:el\s+)?(?:volumen|sonido)\b", r"\bmas (?:fuerte|alto|volumen)\b")),
    Rule("video_volumen_bajar", (r"\bbaja\s+(?:el\s+)?(?:volumen|sonido)\b", r"\bmas (?:bajo|suave|bajito)\b")),
    Rule("video_silenciar", (r"\bsilencia(?:lo)?\b", r"\bquita\s+(?:el\s+)?sonido\b", r"\bmutea(?:lo)?\b")),
    Rule("video_adelantar", (rf"\b(?:adelanta|avanza)(?:lo)?{_SEEK_TAIL}",), _seconds),
    Rule("video_retroceder", (rf"\b(?:retrocede|regresa|atrasa|retrasa)(?:lo)?{_SEEK_TAIL}",), _seconds),
    Rule("video_siguiente", (r"\bsiguiente\b",)),
    Rule("video_anterior", (r"\banterior\b",)),
)

PLAY_RULES: tuple[Rule, ...] = (
    Rule(
        "youtube_reproducir_indice",
        (rf"^(?:pon|reproduce|abre|elige|quiero)?\s*(?:el|la)?\s*(?:video\s+)?(?:numero\s+)?{_N}(?:\s+video)?$",),
        _index,
    ),
    # The most general rule ("pon <anything>"): always last.
    Rule("youtube_reproducir", (r"^(?:pon(?:me)?|reproduce|toca)\s+(?P<tema>.+)$",), _topic),
)
