"""CA-04.1: every system intent is recognized with at least 2 phrases. CA-05.1: unknown phrases."""

import pytest

from app.domain.rule_parser import RuleParser

parser = RuleParser()


@pytest.mark.parametrize(
    ("phrase", "intent"),
    [
        ("ayuda", "ayuda"),
        ("¿Qué puedes hacer?", "ayuda"),
        ("Raddan, ayúdame", "ayuda"),
        ("repite", "repetir"),
        ("¿Qué dijiste?", "repetir"),
        ("más despacio", "velocidad_voz"),
        ("habla más rápido", "velocidad_voz"),
        ("silencio", "pausar_escucha"),
        ("deja de escuchar", "pausar_escucha"),
        ("Raddan, despierta", "reanudar_escucha"),
        ("vuelve a escucharme", "reanudar_escucha"),
        ("cancela", "cancelar"),
        ("detente", "cancelar"),
        ("¿Qué hora es?", "hora"),
        ("Raddan, dime la hora", "hora"),
        ("¿Qué día es hoy?", "fecha"),
        ("qué fecha es", "fecha"),
    ],
)
def test_system_intents(phrase: str, intent: str) -> None:
    result = parser.parse(phrase)
    assert result.intencion == intent
    assert result.confianza == 1.0


@pytest.mark.parametrize(
    ("phrase", "direction"),
    [
        ("más despacio", "bajar"),
        ("habla más lento", "bajar"),
        ("más rápido", "subir"),
        ("habla rápido por favor", "subir"),
    ],
)
def test_speech_rate_direction(phrase: str, direction: str) -> None:
    assert parser.parse(phrase).parametros == {"direccion": direction}


@pytest.mark.parametrize(
    "phrase", ["MÁS DESPACIO", "más despacio", "mas despacio", "Oye, más despacio, por favor"]
)
def test_case_accents_and_courtesy_do_not_matter(phrase: str) -> None:
    assert parser.parse(phrase).intencion == "velocidad_voz"


@pytest.mark.parametrize("phrase", ["hola qué tal", "el clima está bonito", "Raddan"])
def test_unknown_phrase(phrase: str) -> None:
    result = parser.parse(phrase)
    assert result.intencion == "desconocido"
    assert result.confianza == 0.0
    assert result.parametros == {}
