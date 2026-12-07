"""Web search and reader-mode intents (spec 003, HU-10 to HU-12). Patterns run over normalized text."""

import re

from app.domain.rule_parser_base import Rule


def _topic(found: re.Match[str]) -> dict[str, str | int]:
    return {"tema": found.group("tema").strip()}


# Before YouTube and the system rules: "repite el párrafo" is not `repetir`,
# "regresa a los resultados" is not `video_retroceder`, "busca en internet videos…" is a web search.
READING_RULES: tuple[Rule, ...] = (
    Rule(
        "web_buscar",
        (
            r"^(?:busca(?:r|me)?|investiga)\s+en\s+(?:internet|google|la web|la red)\s+"
            r"(?:sobre\s+|de\s+)?(?P<tema>.+)$",
            r"^(?:busca(?:r|me)?|dame)\s+(?:informacion|info)\s+(?:de|sobre|acerca de)\s+(?P<tema>.+)$",
            r"^(?:googlea|buscame en google)\s+(?P<tema>.+)$",
        ),
        _topic,
    ),
    Rule(
        "web_mas_resultados",
        (r"^(?:lee(?:me)?\s+|muestra(?:me)?\s+|dame\s+|quiero\s+)?(?:mas|otros|los siguientes)\s+resultados$",),
    ),
    Rule(
        "lectura_continuar",
        (r"^(?:sigue|continua)\s+leyendo$", r"^lee\s+(?:el\s+)?(?:siguiente|otro)(?:\s+parrafo)?$"),
    ),
    Rule("lectura_pausar", (r"^(?:para|deja de leer|para de leer|ya no leas|no leas mas)$",)),
    Rule("lectura_repetir", (r"^vuelve a leer(?:lo)?$", r"^(?:repite|relee)\s+(?:el|ese|este)\s+parrafo$")),
    Rule("lectura_inicio", (r"^(?:lee|leelo|empieza)?\s*desde el (?:principio|inicio|comienzo)$",)),
    Rule("lectura_resumir", (r"^(?:resumelo|resumela|resume(?:lo|la)?|hazme un resumen|dame un resumen)$",)),
    Rule("lectura_volver", (r"^(?:vuelve|regresa|volver|regresar)\s+a\s+(?:los\s+)?resultados$",)),
)

# After the system rules: "qué hora es" stays `hora`, "qué puedes hacer" stays `ayuda`.
QUESTION_RULES: tuple[Rule, ...] = (
    Rule(
        "web_pregunta",
        (
            r"^(?:dime\s+|explicame\s+|sabes\s+)?(?:que|quien|quienes)\s+(?:es|son|fue|fueron|era|eran)\s+(?P<tema>.+)$",
            r"^(?:que significa|que quiere decir|significado de)\s+(?P<tema>.+)$",
        ),
        _topic,
    ),
)

# Last of all: a bare "busca <tema>" that no other rule claimed ("busca videos de…" is still YouTube).
GENERIC_SEARCH_RULES: tuple[Rule, ...] = (
    Rule("web_buscar", (r"^busca(?:r|me)?\s+(?P<tema>.+)$",), _topic),
)
