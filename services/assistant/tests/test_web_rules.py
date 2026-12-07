"""RF-16: intents of spec 003 (HU-10 to HU-12) and their order against other rules."""

import pytest

from app.domain.rule_parser import RuleParser

parser = RuleParser()


@pytest.mark.parametrize(
    ("phrase", "topic"),
    [
        ("Raddan, ¿qué es la fotosíntesis?", "la fotosintesis"),
        ("quién fue José María Arguedas", "jose maria arguedas"),
        ("quiénes son los Kjarkas", "los kjarkas"),
        ("qué significa ayni", "ayni"),
        ("dime qué es un volcán", "un volcan"),
    ],
)
def test_ca_10_1_questions(phrase: str, topic: str) -> None:
    intent = parser.parse(phrase)
    assert intent.intencion == "web_pregunta"
    assert intent.parametros == {"tema": topic}


@pytest.mark.parametrize(
    ("phrase", "topic"),
    [
        ("busca en internet horarios de buses a Lima", "horarios de buses a lima"),
        ("búscame en Google el clima de Ayacucho", "el clima de ayacucho"),
        ("busca información sobre la papa nativa", "la papa nativa"),
        ("busca recetas de ceviche", "recetas de ceviche"),
    ],
)
def test_ca_11_1_web_search(phrase: str, topic: str) -> None:
    intent = parser.parse(phrase)
    assert intent.intencion == "web_buscar"
    assert intent.parametros == {"tema": topic}


@pytest.mark.parametrize(
    ("phrase", "intent"),
    [
        ("lee más resultados", "web_mas_resultados"),
        ("más resultados", "web_mas_resultados"),
        ("sigue leyendo", "lectura_continuar"),
        ("lee el siguiente párrafo", "lectura_continuar"),
        ("para", "lectura_pausar"),
        ("deja de leer", "lectura_pausar"),
        ("vuelve a leer", "lectura_repetir"),
        ("repite el párrafo", "lectura_repetir"),
        ("lee desde el principio", "lectura_inicio"),
        ("desde el inicio", "lectura_inicio"),
        ("resúmelo", "lectura_resumir"),
        ("hazme un resumen", "lectura_resumir"),
        ("vuelve a los resultados", "lectura_volver"),
        ("regresa a los resultados", "lectura_volver"),
    ],
)
def test_ca_12_2_reading_commands(phrase: str, intent: str) -> None:
    assert parser.parse(phrase).intencion == intent


@pytest.mark.parametrize(
    ("phrase", "intent"),
    [
        # Earlier specs keep their meaning.
        ("qué hora es", "hora"),
        ("qué día es hoy", "fecha"),
        ("qué puedes hacer", "ayuda"),
        ("qué estoy viendo", "video_info"),
        ("repite", "repetir"),
        ("continúa", "video_reanudar"),
        ("regresa 30 segundos", "video_retroceder"),
        ("para el video", "video_pausar"),
        ("busca videos de cocina peruana", "youtube_buscar"),
        ("busca en youtube música andina", "youtube_buscar"),
        ("abre el tercero", "youtube_reproducir_indice"),
        ("vuelve a escuchar", "reanudar_escucha"),
        ("mis favoritos", "favoritos_listar"),
        ("qué hice hoy", "historial_leer"),
    ],
)
def test_previous_intents_are_not_captured(phrase: str, intent: str) -> None:
    assert parser.parse(phrase).intencion == intent
