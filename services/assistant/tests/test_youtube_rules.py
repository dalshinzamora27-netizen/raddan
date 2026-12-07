"""Spec 002: YouTube intents. CA-08.1: each control is recognized with at least 2 phrases."""

import pytest

from app.domain.rule_parser import RuleParser

parser = RuleParser()


@pytest.mark.parametrize(
    ("phrase", "topic"),
    [
        ("Raddan, busca videos de cocina peruana", "cocina peruana"),
        ("busca en YouTube gatos graciosos", "gatos graciosos"),
        ("busca en youtube videos de gatos", "gatos"),
        ("pon videos de fútbol", "futbol"),
        ("quiero ver documentales de animales", "documentales de animales"),
        ("muéstrame videos sobre el universo", "el universo"),
        ("busca videos de ayuda psicológica", "ayuda psicologica"),
    ],
)
def test_search(phrase: str, topic: str) -> None:
    result = parser.parse(phrase)
    assert result.intencion == "youtube_buscar"
    assert result.parametros == {"tema": topic}


@pytest.mark.parametrize(
    ("phrase", "index"),
    [
        ("pon el segundo", 2),
        ("reproduce el 2", 2),
        ("el número dos", 2),
        ("pon el tercero", 3),
        ("pon el video 4", 4),
        ("el primero", 1),
        ("pon el noveno", 9),
        ("5", 5),
    ],
)
def test_play_by_index(phrase: str, index: int) -> None:
    result = parser.parse(phrase)
    assert result.intencion == "youtube_reproducir_indice"
    assert result.parametros == {"indice": index}


@pytest.mark.parametrize(
    ("phrase", "topic"),
    [
        ("pon música de Los Kjarkas", "musica de los kjarkas"),
        ("reproduce cumbia peruana", "cumbia peruana"),
        ("ponme algo de jazz", "algo de jazz"),
    ],
)
def test_play_topic_directly(phrase: str, topic: str) -> None:
    result = parser.parse(phrase)
    assert result.intencion == "youtube_reproducir"
    assert result.parametros == {"tema": topic}


@pytest.mark.parametrize(
    ("phrase", "intent"),
    [
        ("pausa", "video_pausar"),
        ("detén el video", "video_pausar"),
        ("para el video", "video_pausar"),
        ("continúa", "video_reanudar"),
        ("sigue", "video_reanudar"),
        ("play", "video_reanudar"),
        ("sube el volumen", "video_volumen_subir"),
        ("más fuerte", "video_volumen_subir"),
        ("baja el volumen", "video_volumen_bajar"),
        ("más bajo", "video_volumen_bajar"),
        ("silencia", "video_silenciar"),
        ("quita el sonido", "video_silenciar"),
        ("siguiente video", "video_siguiente"),
        ("el siguiente", "video_siguiente"),
        ("video anterior", "video_anterior"),
        ("el anterior", "video_anterior"),
        ("cierra el video", "video_cerrar"),
        ("quita el video", "video_cerrar"),
        ("¿qué estoy viendo?", "video_info"),
        ("¿cómo se llama este video?", "video_info"),
    ],
)
def test_controls(phrase: str, intent: str) -> None:
    assert parser.parse(phrase).intencion == intent


@pytest.mark.parametrize(
    ("phrase", "intent", "seconds"),
    [
        ("adelanta 30 segundos", "video_adelantar", 30),
        ("avanza", "video_adelantar", 10),
        ("adelanta un minuto", "video_adelantar", 60),
        ("adelanta dos minutos", "video_adelantar", 120),
        ("retrocede 10 segundos", "video_retroceder", 10),
        ("regresa treinta segundos", "video_retroceder", 30),
        ("retrocede", "video_retroceder", 10),
    ],
)
def test_seek(phrase: str, intent: str, seconds: int) -> None:
    result = parser.parse(phrase)
    assert result.intencion == intent
    assert result.parametros == {"segundos": seconds}


@pytest.mark.parametrize(
    ("phrase", "action"),
    [("pantalla completa", "entrar"), ("pon pantalla completa", "entrar"), ("sal de pantalla completa", "salir")],
)
def test_fullscreen(phrase: str, action: str) -> None:
    result = parser.parse(phrase)
    assert result.intencion == "video_pantalla_completa"
    assert result.parametros == {"accion": action}


@pytest.mark.parametrize(
    ("phrase", "intent"),
    [
        ("silencio", "pausar_escucha"),  # system command, not "silencia" (mute)
        ("detente", "cancelar"),  # system command, not "detén el video" (pause)
        ("más despacio", "velocidad_voz"),  # speech rate, not volume
    ],
)
def test_system_commands_are_not_confused_with_video_controls(phrase: str, intent: str) -> None:
    assert parser.parse(phrase).intencion == intent
