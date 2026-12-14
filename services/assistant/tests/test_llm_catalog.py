"""Validation of the AI interpreter's output (spec 007, CA-21.3 and CA-21.4)."""

import pytest

from app.domain.llm_catalog import ALLOWED_INTENTS, FORBIDDEN_INTENTS, output_schema, validate
from app.domain.rule_parser import ALL_RULES


def raw(intencion: str, confianza: float = 0.9, **parametros: object) -> dict:
    return {"intencion": intencion, "parametros": parametros, "confianza": confianza}


def test_catalog_covers_every_rule_intent_except_forbidden() -> None:
    rule_intents = {rule.intent for rule in ALL_RULES}
    assert rule_intents - FORBIDDEN_INTENTS == set(ALLOWED_INTENTS)
    assert not FORBIDDEN_INTENTS & set(ALLOWED_INTENTS)


def test_valid_intent_with_parameter() -> None:
    intent = validate(raw("youtube_reproducir", tema=" Los Kjarkas ", indice=None))
    assert intent.intencion == "youtube_reproducir"
    assert intent.parametros == {"tema": "Los Kjarkas"}
    assert intent.confianza == 0.9


def test_scroll_intent_from_the_model() -> None:
    """Spec 008, RF-34: the model may also ask to scroll, with a valid direction only."""
    assert validate(raw("desplazar", direccion="bajar")).parametros == {"direccion": "bajar"}
    assert validate(raw("desplazar", direccion="izquierda")).intencion == "desconocido"


def test_intent_without_parameters_drops_extra_values() -> None:
    assert validate(raw("video_pausar", tema="algo")).parametros == {}


@pytest.mark.parametrize("name", sorted(FORBIDDEN_INTENTS) + ["borrar_todo", "desconocido"])
def test_forbidden_or_unknown_intents_become_unknown(name: str) -> None:
    assert validate(raw(name, indice=1)).intencion == "desconocido"


@pytest.mark.parametrize(
    ("name", "params"),
    [
        ("youtube_reproducir", {}),
        ("youtube_reproducir", {"tema": ""}),
        ("youtube_reproducir", {"tema": "x" * 201}),
        ("youtube_reproducir_indice", {"indice": 0}),
        ("youtube_reproducir_indice", {"indice": 51}),
        ("youtube_reproducir_indice", {"indice": "2"}),
        ("youtube_reproducir_indice", {"indice": True}),
        ("video_adelantar", {"segundos": 4000}),
        ("velocidad_voz", {"direccion": "arriba"}),
        ("preferencia_volumen", {"valor": 101}),
        ("preferencia_contraste", {"activar": "tal vez"}),
    ],
)
def test_invalid_parameters_become_unknown(name: str, params: dict) -> None:
    assert validate(raw(name, **params)).intencion == "desconocido"


@pytest.mark.parametrize("confidence", [0.59, 1.5, -1, "alta", None, True])
def test_low_or_invalid_confidence_becomes_unknown(confidence: object) -> None:
    assert validate(raw("ayuda", confidence)).intencion == "desconocido"


@pytest.mark.parametrize("value", [None, [], "texto", 3])
def test_non_object_output_becomes_unknown(value: object) -> None:
    assert validate(value).intencion == "desconocido"


def test_schema_lists_only_allowed_intents() -> None:
    schema = output_schema()
    enum = schema["properties"]["intencion"]["enum"]
    assert set(enum) == set(ALLOWED_INTENTS) | {"desconocido"}
    assert schema["additionalProperties"] is False
