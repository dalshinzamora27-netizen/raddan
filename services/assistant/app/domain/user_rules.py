"""Account intents (spec 004): favorites, history, preferences and yes/no confirmations."""

import re

from app.domain.numbers import ORDINAL_OR_CARDINAL, to_int
from app.domain.rule_parser_base import Rule

_N = rf"(?P<n>\d+|{ORDINAL_OR_CARDINAL})"
_FAV_N = rf"(?:el\s+|mi\s+)?favorito\s+(?:numero\s+)?{_N}\b"


def _index(found: re.Match[str]) -> dict[str, str | int]:
    return {"indice": to_int(found.group("n")) or 1}


def _text_size(found: re.Match[str]) -> dict[str, str | int]:
    smaller = re.search(r"pequena|chica|chiquita|menos", found.group(0))
    return {"direccion": "bajar" if smaller else "subir"}


def _contrast(found: re.Match[str]) -> dict[str, str | int]:
    off = re.search(r"\b(desactiva|quita|apaga|sin)\b", found.group(0))
    return {"activar": "no" if off else "si"}


def _volume(found: re.Match[str]) -> dict[str, str | int]:
    return {"valor": max(0, min(100, to_int(found.group("n")) or 0))}


# Before every other group: "muéstrame mis favoritos" must not become a YouTube search,
# and "pon mi favorito 2" must not become "play <topic>".
USER_RULES: tuple[Rule, ...] = (
    Rule("favorito_borrar", (rf"\b(?:borra|elimina|quita)\s+{_FAV_N}",), _index),
    Rule("favorito_abrir", (rf"\b(?:pon|abre|reproduce|toca)\s+{_FAV_N}", rf"^{_FAV_N}$"), _index),
    Rule(
        "favorito_guardar",
        (
            r"\b(?:guarda|agrega|anade)(?:lo|la)?\s+(?:esto\s+|este video\s+|esta pagina\s+)?"
            r"(?:a|en)\s+(?:mis\s+)?favoritos\b",
            r"^(?:guardalo|guardala|guardar)$",
        ),
    ),
    # Anchored: the whole phrase is about favorites ("busca videos de mis favoritos del verano" is a search).
    Rule("favoritos_listar", (r"^(?:(?:lee|muestra|muestrame|dime|abre|quiero ver)\s+)?(?:mis|los)\s+favoritos$",)),
    Rule("historial_borrar", (r"\b(?:borra|elimina|limpia)\s+(?:mi|el)\s+historial\b",)),
    Rule("historial_leer", (r"\bque hice hoy\b", r"\b(?:mi|el)\s+historial\b")),
    Rule(
        "preferencia_texto",
        (r"\b(?:letra|texto)\s+mas\s+(?:grande|pequena|chica|chiquita)\b", r"\b(?:agranda|achica)\s+(?:la\s+)?letra\b"),
        _text_size,
    ),
    Rule(
        "preferencia_contraste",
        (r"\b(?:activa|desactiva|quita|pon|apaga)\s+(?:el\s+)?(?:modo\s+)?(?:de\s+)?alto contraste\b",),
        _contrast,
    ),
    Rule("preferencia_volumen", (rf"\bvolumen por defecto\s+(?:en|a|al)\s+{_N}",), _volume),
    Rule("confirmar_si", (r"^(?:si|claro|confirmo|de acuerdo|dale|ok|okay|hazlo)(?:\s+(?:por favor|seguro))?$",)),
    Rule("confirmar_no", (r"^(?:no|mejor no|no gracias|negativo)$",)),
)
