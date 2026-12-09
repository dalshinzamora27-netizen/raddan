# Tareas: Spec 007 (intérprete con IA y circuit breaker)

- [x] T-01 Escribir la spec, el plan y las tareas
- [x] T-02 Catálogo de intenciones permitidas, esquema de salida y validación (`llm_catalog.py`)
- [x] T-03 Circuit breaker con estado en Redis (`circuit_breaker.py`)
- [x] T-04 Adaptador de Claude con salida estructurada, timeout y sin reintentos (`claude_classifier.py`)
- [x] T-05 `HybridParser`: reglas, caché, breaker e IA (`hybrid_parser.py`)
- [x] T-06 Endpoint `/interpret` asíncrono y estado de la IA en `/health`
- [x] T-07 Variables opcionales en `docker-compose.yml` y `.env.example`
- [x] T-08 Pruebas con cliente falso y Redis falso (217 pruebas del servicio en verde)
- [x] T-09 Verificar que el contenedor arranca sin clave (`"ia": "desactivado"`)
- [x] T-10 Probar con una clave real: `scripts/evaluar_ia.py` con 40 frases en Haiku 5.5 y Opus 5.5
  (resultados en `docs/resultados/ia-haiku.json` e `ia-opus.json`)
- [x] T-11 Modelo por defecto `claude-haiku-5-5` en el código, `docker-compose.yml` y `.env.example`
