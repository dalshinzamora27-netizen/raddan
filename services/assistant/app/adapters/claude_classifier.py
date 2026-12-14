"""Intent classification with Claude (spec 007). Only the command text is sent (RNF-33)."""

import asyncio
import json

import anthropic

from app.domain.intents import Intent
from app.domain.llm_catalog import ALLOWED_INTENTS, output_schema, validate

# Same accuracy as Opus in the real evaluation, half the latency, ~40x cheaper (spec 007, section 6).
DEFAULT_MODEL = "claude-haiku-5-5"

SYSTEM_PROMPT = f"""Eres el intérprete de comandos de Raddan, un asistente web controlado por voz para \
personas que no pueden usar teclado ni ratón. Recibes una frase en español (Perú) transcrita por \
reconocimiento de voz, que puede traer errores de transcripción, y la conviertes en una intención.

Intenciones posibles y el parámetro que necesita cada una (null si no necesita):
{json.dumps(ALLOWED_INTENTS, ensure_ascii=False)}

Parámetros:
- tema: lo que el usuario quiere buscar, ver o saber, sin verbos ni cortesías ("cumbia andina").
- indice: número de resultado o de favorito (1 a 50).
- segundos: cuánto adelantar o retroceder; "un minuto" es 60. Si no lo dice, usa 10.
- direccion: "subir" o "bajar" (más rápido, más grande o hacia arriba es subir; hacia abajo es bajar).
- accion: "entrar" o "salir" de pantalla completa.
- activar: "si" o "no" para el alto contraste.
- valor: volumen por defecto de 0 a 100.
Deja en null todos los parámetros que la intención no usa.

Reglas:
- Para escuchar música o ver un video concreto usa youtube_reproducir; para ver una lista de videos, youtube_buscar.
- Para mover la pantalla o la página hacia arriba o hacia abajo usa desplazar; para el sonido, el volumen.
- Para una pregunta de conocimiento ("quién fue...", "por qué...") usa web_pregunta; para buscar páginas, web_buscar.
- Si la frase es una conversación, no pide nada que esté en la lista, o pide borrar algo o confirmar algo, \
responde "desconocido".
- confianza va de 0 a 1: qué tan seguro estás de que esa es la intención del usuario."""


class ClaudeUnavailableError(Exception):
    """The model could not be reached in time or answered with an error."""


class ClaudeIntentClassifier:
    def __init__(
        self,
        client: anthropic.AsyncAnthropic,
        model: str = DEFAULT_MODEL,
        timeout_seconds: float = 4.0,
    ) -> None:
        self._client = client
        self._model = model
        self._timeout = timeout_seconds

    async def classify(self, text: str) -> Intent:
        """Returns a validated intent. Raises ClaudeUnavailableError on timeout or API failure."""
        try:
            async with asyncio.timeout(self._timeout):
                response = await self._client.beta.messages.create(**self._request(text))
        except (TimeoutError, anthropic.APIError) as error:
            raise ClaudeUnavailableError(str(error)) from error

        # A refusal or a cut answer is not an outage: the phrase is simply not understood.
        if response.stop_reason != "end_turn":
            return Intent.unknown()
        answer = next((block.text for block in response.content if block.type == "text"), "")
        try:
            return validate(json.loads(answer))
        except json.JSONDecodeError:
            return Intent.unknown()

    def _request(self, text: str) -> dict:
        request: dict = {
            "model": self._model,
            # Room for brief thinking plus a short JSON answer.
            "max_tokens": 1024,
            "system": SYSTEM_PROMPT,
            "messages": [{"role": "user", "content": text}],
            "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": output_schema()}},
        }
        if not self._model.startswith("claude-haiku"):
            # Server-side fallback: if the model declines, the API reruns the request on another model.
            request["betas"] = ["server-side-fallback-2026-07-01"]
            request["fallbacks"] = "default"
        return request
