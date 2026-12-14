"""Intents the AI interpreter may return, and validation of its output (spec 007, section 4)."""

from typing import Any

from app.domain.intents import UNKNOWN, Intent

MIN_CONFIDENCE = 0.6

# intent -> the parameter it needs (None when it takes no parameters).
ALLOWED_INTENTS: dict[str, str | None] = {
    # spec 001
    "ayuda": None,
    "repetir": None,
    "velocidad_voz": "direccion",
    "pausar_escucha": None,
    "reanudar_escucha": None,
    "cancelar": None,
    "hora": None,
    "fecha": None,
    # spec 008
    "desplazar": "direccion",
    # spec 002
    "youtube_buscar": "tema",
    "youtube_reproducir": "tema",
    "youtube_reproducir_indice": "indice",
    "video_pausar": None,
    "video_reanudar": None,
    "video_volumen_subir": None,
    "video_volumen_bajar": None,
    "video_silenciar": None,
    "video_adelantar": "segundos",
    "video_retroceder": "segundos",
    "video_siguiente": None,
    "video_anterior": None,
    "video_pantalla_completa": "accion",
    "video_cerrar": None,
    "video_info": None,
    # spec 003
    "web_buscar": "tema",
    "web_pregunta": "tema",
    "web_mas_resultados": None,
    "lectura_continuar": None,
    "lectura_pausar": None,
    "lectura_repetir": None,
    "lectura_inicio": None,
    "lectura_resumir": None,
    "lectura_volver": None,
    # spec 004 (no destructive intents and no confirmations: CA-21.4)
    "favorito_abrir": "indice",
    "favorito_guardar": None,
    "favoritos_listar": None,
    "historial_leer": None,
    "preferencia_texto": "direccion",
    "preferencia_contraste": "activar",
    "preferencia_volumen": "valor",
}

FORBIDDEN_INTENTS = frozenset({"favorito_borrar", "historial_borrar", "confirmar_si", "confirmar_no"})

_INT_RANGES = {"indice": (1, 50), "segundos": (1, 3600), "valor": (0, 100)}
_CHOICES = {"direccion": {"subir", "bajar"}, "accion": {"entrar", "salir"}, "activar": {"si", "no"}}
PARAMETER_NAMES = ("tema", "indice", "segundos", "direccion", "accion", "activar", "valor")


def _valid_value(name: str, value: Any) -> str | int | None:
    if name == "tema":
        if isinstance(value, str) and 1 <= len(value.strip()) <= 200:
            return value.strip()
        return None
    if name in _INT_RANGES:
        low, high = _INT_RANGES[name]
        if isinstance(value, int) and not isinstance(value, bool) and low <= value <= high:
            return value
        return None
    if isinstance(value, str) and value in _CHOICES[name]:
        return value
    return None


def validate(raw: Any) -> Intent:
    """Turns the model's JSON into an Intent, or `desconocido` if anything is off (CA-21.3)."""
    if not isinstance(raw, dict):
        return Intent.unknown()
    name = raw.get("intencion")
    confidence = raw.get("confianza")
    if name not in ALLOWED_INTENTS or not isinstance(confidence, int | float) or isinstance(confidence, bool):
        return Intent.unknown()
    if not MIN_CONFIDENCE <= confidence <= 1.0:
        return Intent.unknown()

    params: dict[str, str | int] = {}
    needed = ALLOWED_INTENTS[name]
    if needed is not None:
        given = raw.get("parametros")
        value = _valid_value(needed, given.get(needed)) if isinstance(given, dict) else None
        if value is None:
            return Intent.unknown()
        params[needed] = value
    return Intent(intencion=name, parametros=params, confianza=round(float(confidence), 2))


def output_schema() -> dict[str, Any]:
    """JSON schema for structured outputs. Ranges are checked afterwards by `validate`."""
    types = {"tema": "string", "indice": "integer", "segundos": "integer", "valor": "integer"}
    properties = {name: {"type": [types.get(name, "string"), "null"]} for name in PARAMETER_NAMES}
    return {
        "type": "object",
        "properties": {
            "intencion": {"type": "string", "enum": [*ALLOWED_INTENTS, UNKNOWN]},
            "parametros": {
                "type": "object",
                "properties": properties,
                "required": list(PARAMETER_NAMES),
                "additionalProperties": False,
            },
            "confianza": {"type": "number"},
        },
        "required": ["intencion", "parametros", "confianza"],
        "additionalProperties": False,
    }
