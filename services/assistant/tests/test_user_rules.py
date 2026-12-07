"""Spec 004: account intents."""

import pytest

from app.domain.rule_parser import RuleParser

parser = RuleParser()


@pytest.mark.parametrize(
    ("phrase", "intent", "params"),
    [
        ("guarda en favoritos", "favorito_guardar", {}),
        ("guárdalo en mis favoritos", "favorito_guardar", {}),
        ("agrega este video a favoritos", "favorito_guardar", {}),
        ("mis favoritos", "favoritos_listar", {}),
        ("muéstrame mis favoritos", "favoritos_listar", {}),
        ("lee mis favoritos", "favoritos_listar", {}),
        ("pon mi favorito 2", "favorito_abrir", {"indice": 2}),
        ("abre el favorito número dos", "favorito_abrir", {"indice": 2}),
        ("favorito tres", "favorito_abrir", {"indice": 3}),
        ("borra el favorito 2", "favorito_borrar", {"indice": 2}),
        ("elimina mi favorito número uno", "favorito_borrar", {"indice": 1}),
        ("¿qué hice hoy?", "historial_leer", {}),
        ("mi historial", "historial_leer", {}),
        ("borra mi historial", "historial_borrar", {}),
        ("letra más grande", "preferencia_texto", {"direccion": "subir"}),
        ("letra más pequeña", "preferencia_texto", {"direccion": "bajar"}),
        ("activa el alto contraste", "preferencia_contraste", {"activar": "si"}),
        ("desactiva el alto contraste", "preferencia_contraste", {"activar": "no"}),
        ("volumen por defecto en 50", "preferencia_volumen", {"valor": 50}),
        ("volumen por defecto al 120", "preferencia_volumen", {"valor": 100}),
        ("sí", "confirmar_si", {}),
        ("claro", "confirmar_si", {}),
        ("sí, por favor", "confirmar_si", {}),
        ("no", "confirmar_no", {}),
        ("mejor no", "confirmar_no", {}),
    ],
)
def test_account_intents(phrase: str, intent: str, params: dict) -> None:
    result = parser.parse(phrase)
    assert result.intencion == intent
    assert result.parametros == params


@pytest.mark.parametrize(
    ("phrase", "intent"),
    [
        ("pon el segundo", "youtube_reproducir_indice"),  # a search result, not a favorite
        ("busca videos de mis favoritos del verano", "youtube_buscar"),
        ("silencio", "pausar_escucha"),
        ("no sé qué poner", "desconocido"),  # "no" only confirms when it is the whole phrase
    ],
)
def test_account_rules_do_not_steal_other_commands(phrase: str, intent: str) -> None:
    assert parser.parse(phrase).intencion == intent
