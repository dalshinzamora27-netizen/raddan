# Plan técnico: Spec 007 (intérprete con IA y circuit breaker)

## 1. Flujo

```
POST /interpret
   │
   ▼
RuleParser ──reconoce──▶ respuesta (confianza 1.0, sin IA)            CA-21.1
   │ desconocido
   ▼
¿IA configurada? ──no──▶ desconocido                                    CA-22.1
   │ sí
   ▼
Caché Redis  llm:intent:<sha256(frase normalizada)>  ──HIT──▶ respuesta CA-21.5
   │ MISS
   ▼
CircuitBreaker.allow() ──no (abierto / Redis caído)──▶ desconocido      CA-22.3, CA-22.5
   │ sí
   ▼
Claude (timeout 4 s, sin reintentos) ──error/timeout──▶ record_failure → desconocido   CA-22.2
   │ ok
   ▼
validate() contra el catálogo ──▶ record_success, guardar en caché ──▶ respuesta       CA-21.3
```

## 2. Componentes

| Archivo | Rol |
|---|---|
| `app/domain/llm_catalog.py` | Catálogo de intenciones permitidas, esquema JSON de salida y `validate()` |
| `app/domain/circuit_breaker.py` | Circuit breaker con estado en Redis (cerrado, abierto, medio abierto) |
| `app/domain/hybrid_parser.py` | `HybridParser`: reglas → caché → breaker → IA |
| `app/adapters/claude_classifier.py` | Adaptador del SDK oficial `anthropic` (patrón hexagonal: el dominio no conoce el SDK) |
| `app/main.py` | Arma el parser según las variables de entorno; `/health` expone el estado de la IA |

## 3. Decisiones

- **Reglas primero (ADR-10).** Las reglas son instantáneas, gratis y deterministas. La IA solo se usa
  para lo que las reglas no entienden, así el p95 de RNF-01 no cambia para los comandos conocidos.
- **Salida estructurada.** Se usa `output_config.format` con un esquema JSON cuyo campo `intencion` es un
  `enum` con el catálogo. Aun así, la salida se valida en el servidor (rangos, tipos y lista prohibida):
  no se confía en el modelo para nada que afecte la seguridad.
- **Intenciones destructivas excluidas.** Borrar favoritos o historial y confirmar acciones requiere una
  frase exacta de las reglas: un error de la IA nunca puede borrar datos.
- **Circuit breaker en Redis.** Con varias réplicas (spec 006), un breaker en memoria abriría por réplica
  y cada una seguiría golpeando a la IA. En Redis el estado es único y el modo medio abierto deja pasar
  una sola prueba en todo el clúster (`SET NX`). Si Redis falla, el breaker se comporta como abierto.
- **Sin reintentos del SDK** (`max_retries=0`) y `asyncio.timeout(4)`: un reintento duplicaría la espera
  del usuario. El breaker se encarga de los fallos repetidos.
- **Rechazo o respuesta cortada** (`stop_reason` distinto de `end_turn`) se trata como `desconocido`, no
  como fallo: no es una caída del servicio y no debe abrir el circuito.
- **Modelo configurable** con `ANTHROPIC_MODEL` (por defecto `claude-haiku-5-5`, esfuerzo `low`). La
  evaluación real de la T-10 (spec, sección 6) mostró la misma precisión que `claude-opus-5-5` con menos
  de la mitad de la latencia y unas 40 veces menos costo. Si se configura Opus, se activa el *fallback*
  del lado del servidor (`fallbacks: "default"`), que repite la petición en otro modelo si el primero la
  rechaza.
- **Las reglas siguen teniendo prioridad aunque se equivoquen.** La evaluación encontró frases que las
  reglas interpretan mal con confianza 1.0 ("enséñame otras opciones de páginas" se toma como búsqueda de
  videos), y en esos casos la IA no se consulta. Se acepta por ahora: corregir esas reglas es trabajo de
  las specs 001 a 003.
- **Caché de 24 h** por frase normalizada: los comandos se repiten mucho; ahorra costo y latencia.
  Los fallos no se guardan en caché.

## 4. Configuración

| Variable | Por defecto | Uso |
|---|---|---|
| `ANTHROPIC_API_KEY` | vacío | Sin ella, solo reglas |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | Modelo de Claude |
| `LLM_TIMEOUT_SECONDS` | `4` | Tiempo límite por llamada |
| `REDIS_URL` | `redis://redis:6379/0` | Caché y circuit breaker |

## 5. Pruebas

| Archivo | Cubre |
|---|---|
| `tests/test_llm_catalog.py` | CA-21.3, CA-21.4 |
| `tests/test_circuit_breaker.py` | CA-22.3, CA-22.4, CA-22.5 |
| `tests/test_claude_classifier.py` | CA-21.2, CA-21.4, RNF-32, RNF-33 (cliente falso, sin costo) |
| `tests/test_hybrid_parser.py` | CA-21.1, CA-21.2, CA-21.5, CA-22.1, CA-22.2, CA-22.3 |
| `tests/test_api.py` | CA-21.2 por HTTP, CA-22.6 |
