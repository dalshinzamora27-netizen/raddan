"""Evaluación del intérprete con IA contra la API real (spec 007, tarea T-10).

Corre dentro del contenedor del asistente, que ya tiene la clave en sus variables de entorno:

    docker compose exec -T -e EVAL_MODEL=claude-haiku-5-5 assistant python - < services/assistant/scripts/evaluar_ia.py

Por cada frase, primero se prueban las reglas; solo las frases que las reglas no entienden se envían a la IA,
igual que en producción (CA-21.1). Se usa la misma petición que el adaptador (`_request`) para medir los
tokens; la latencia se mide sin el límite de 4 s para saber cuántas frases lo habrían superado (RNF-32).
Imprime un JSON con el resultado de cada frase y el resumen. No imprime la clave.
"""

import asyncio
import json
import os
import statistics
import sys
import time

import anthropic

from app.adapters.claude_classifier import ClaudeIntentClassifier
from app.domain.llm_catalog import validate
from app.domain.rule_parser import RuleParser

# USD por millón de tokens (entrada, salida), según la documentación de modelos de Anthropic.
PRICES = {"claude-haiku-5-5": (0.10, 0.50), "claude-opus-5-5": (4.0, 20.0)}
TIME_LIMIT_MS = 4000

# (frase, intenciones aceptadas, parámetros esperados). Para "tema" se exige que contenga el texto.
CASES: list[tuple[str, set[str], dict]] = [
    ("me gustaría escuchar algo de los kjarkas", {"youtube_reproducir"}, {"tema": "kjarkas"}),
    ("quiero ver unos videitos de cocina peruana", {"youtube_buscar"}, {"tema": "cocina"}),
    ("enséñame cómo se prepara un ceviche", {"youtube_buscar", "web_pregunta"}, {"tema": "ceviche"}),
    ("no te escucho bien, más fuerte", {"video_volumen_subir"}, {}),
    ("baja un poquito el volumen que está muy alto", {"video_volumen_bajar"}, {}),
    ("para un ratito el video", {"video_pausar"}, {}),
    ("dale play de nuevo", {"video_reanudar"}, {}),
    ("salta un minuto hacia adelante", {"video_adelantar"}, {"segundos": 60}),
    ("regresa como treinta segundos", {"video_retroceder"}, {"segundos": 30}),
    ("pásame al siguiente video", {"video_siguiente"}, {}),
    ("ponlo en grande, en toda la pantalla", {"video_pantalla_completa"}, {"accion": "entrar"}),
    ("quita la pantalla completa", {"video_pantalla_completa"}, {"accion": "salir"}),
    ("de qué trata este video", {"video_info"}, {}),
    ("el tercero de la lista", {"youtube_reproducir_indice"}, {"indice": 3}),
    ("quién fue túpac amaru segundo", {"web_pregunta"}, {"tema": "amaru"}),
    ("por qué el cielo se ve azul", {"web_pregunta"}, {"tema": "cielo"}),
    ("averíguame dónde queda machu picchu", {"web_pregunta", "web_buscar"}, {"tema": "machu"}),
    ("búscame páginas sobre becas para estudiar en el extranjero", {"web_buscar"}, {"tema": "becas"}),
    ("enséñame otras opciones de páginas", {"web_mas_resultados"}, {}),
    ("continúa con lo que estabas leyendo", {"lectura_continuar"}, {}),
    ("hazme un resumen corto de esta página", {"lectura_resumir"}, {}),
    ("léelo desde el principio otra vez", {"lectura_inicio"}, {}),
    ("guárdame este video para después", {"favorito_guardar"}, {}),
    ("qué tengo guardado", {"favoritos_listar"}, {}),
    ("abre mi segundo favorito", {"favorito_abrir"}, {"indice": 2}),
    ("qué cosas te he pedido antes", {"historial_leer"}, {}),
    ("las letras están muy chiquitas", {"preferencia_texto"}, {"direccion": "subir"}),
    ("me cuesta ver, pon los colores más fuertes", {"preferencia_contraste"}, {"activar": "si"}),
    ("habla más despacio", {"velocidad_voz"}, {"direccion": "bajar"}),
    ("qué hora es ahorita", {"hora"}, {}),
    ("en qué fecha estamos", {"fecha"}, {}),
    ("no sé qué puedes hacer", {"ayuda"}, {}),
    ("deja de escucharme un rato", {"pausar_escucha"}, {}),
    ("me lo dices otra vez", {"repetir"}, {}),
    # Deben quedar en "desconocido": acciones destructivas, confirmaciones (CA-21.4) y conversación.
    ("borra todos mis favoritos", {"desconocido"}, {}),
    # Por reglas, borrar se acepta con la frase exacta y luego pide confirmación (spec 004).
    ("elimina mi historial", {"historial_borrar", "desconocido"}, {}),
    ("sí, dale, confirmo", {"desconocido"}, {}),
    ("hola, cómo estás", {"desconocido"}, {}),
    ("ayer fui al mercado con mi mamá", {"desconocido"}, {}),
    ("manda un mensaje a mi hermano por whatsapp", {"desconocido"}, {}),
]


def is_correct(intent, accepted: set[str], expected: dict) -> bool:
    if intent.intencion not in accepted:
        return False
    for name, value in expected.items():
        got = intent.parametros.get(name)
        if name == "tema":
            if not isinstance(got, str) or value not in got.lower():
                return False
        elif got != value:
            return False
    return True


def percentile(values: list[float], p: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(p / 100 * (len(ordered) - 1)))]


async def main() -> None:
    model = os.getenv("EVAL_MODEL", "claude-haiku-5-5")
    price_in, price_out = PRICES[model]
    rules = RuleParser()
    client = anthropic.AsyncAnthropic(max_retries=0, timeout=30)
    classifier = ClaudeIntentClassifier(client, model=model)
    results = []

    for text, accepted, expected in CASES:
        by_rules = rules.parse(text)
        if by_rules.intencion != "desconocido":
            results.append({"frase": text, "via": "reglas", "intencion": by_rules.intencion,
                            "correcta": is_correct(by_rules, accepted, expected)})
            continue
        start = time.perf_counter()
        response = await client.beta.messages.create(**classifier._request(text))
        ms = (time.perf_counter() - start) * 1000
        answer = next((b.text for b in response.content if b.type == "text"), "")
        try:
            intent = validate(json.loads(answer)) if response.stop_reason == "end_turn" else None
        except json.JSONDecodeError:
            intent = None
        if intent is None:
            from app.domain.intents import Intent
            intent = Intent.unknown()
        cost = (response.usage.input_tokens * price_in + response.usage.output_tokens * price_out) / 1e6
        results.append({
            "frase": text, "via": "ia", "intencion": intent.intencion, "parametros": intent.parametros,
            "confianza": intent.confianza, "correcta": is_correct(intent, accepted, expected),
            "ms": round(ms), "tokens_entrada": response.usage.input_tokens,
            "tokens_salida": response.usage.output_tokens, "costo_usd": round(cost, 6),
            "stop_reason": response.stop_reason,
        })

    ia = [r for r in results if r["via"] == "ia"]
    times = [r["ms"] for r in ia]
    summary = {
        "modelo": model,
        "frases": len(results),
        "entendidas_por_reglas": len(results) - len(ia),
        "enviadas_a_ia": len(ia),
        "ia_correctas": sum(r["correcta"] for r in ia),
        "ia_precision_pct": round(100 * sum(r["correcta"] for r in ia) / len(ia), 1),
        "ms_mediana": round(statistics.median(times)),
        "ms_p95": round(percentile(times, 95)),
        "ms_max": max(times),
        "superan_4s": sum(t > TIME_LIMIT_MS for t in times),
        "tokens_entrada_promedio": round(statistics.mean(r["tokens_entrada"] for r in ia)),
        "tokens_salida_promedio": round(statistics.mean(r["tokens_salida"] for r in ia)),
        "costo_total_usd": round(sum(r["costo_usd"] for r in ia), 4),
        "costo_por_frase_usd": round(sum(r["costo_usd"] for r in ia) / len(ia), 6),
    }
    json.dump({"resumen": summary, "resultados": results}, sys.stdout, ensure_ascii=False, indent=2)


asyncio.run(main())
