# Plan técnico: Spec 001, Núcleo de voz

> Generado a partir de `spec.md`. Si la spec cambia, este plan se actualiza primero.

## 1. Reparto de responsabilidades

| Parte | Dónde vive | Por qué |
|---|---|---|
| Reconocimiento continuo de voz (RF-01) | Frontend, `frontend/src/voice/` | La Web Speech API solo existe en el navegador (ADR-03) |
| Palabra de activación "Raddan" (RF-02) | Frontend | Se evalúa sobre cada frase reconocida, sin ir a la red |
| Frase → intención (RF-03) | **Servicio de asistente**, `services/assistant/` | Lógica central, probada en aislamiento y escalable horizontalmente |
| Respuesta por voz y texto (RF-04) | Frontend | Síntesis de voz del navegador |
| Ejecución de comandos del sistema (RF-05) | Frontend, `frontend/src/commands/` | Afectan al estado de la sesión de voz, que vive en el navegador |
| Registro de comandos (RF-06) | Frontend → servicio de usuarios | Se implementa con la spec 004 |
| Contador de 3 "no entendí" seguidos (CA-05.2) | Frontend | El servicio de asistente no guarda estado (RNF-03) |

## 2. Servicio de asistente

### Contrato

`POST /interpret`

```json
// petición
{ "texto": "Raddan, habla más despacio por favor" }

// respuesta 200
{ "intencion": "velocidad_voz", "parametros": { "direccion": "bajar" }, "confianza": 1.0 }
```

- `texto`: obligatorio, de 1 a 500 caracteres; si no, responde 422.
- Si ninguna regla coincide: `{ "intencion": "desconocido", "parametros": {}, "confianza": 0.0 }`.

`GET /health` → `{ "status": "ok", "service": "assistant" }`

### Diseño interno

```
routers/interpret.py  →  domain/normalizer.py  →  domain/rule_parser.py  →  Intent
                                                   (implementa IntentParser)
```

- **Normalizador** (CA-04.2): minúsculas, sin tildes, sin signos de puntuación, sin palabras de cortesía
  ni la palabra de activación ("por favor", "oye", "raddan").
- **IntentParser** (interfaz, patrón Strategy): `parse(texto) -> Intent`. Hoy la implementa `RuleParser`;
  mañana un `LLMParser` con `RuleParser` como respaldo (ADR-05).
- **RuleParser**: lista ordenada de reglas; cada regla tiene una intención, varios patrones (regex sobre el
  texto normalizado) y un extractor opcional de parámetros. Gana la primera regla que coincide.

### Intenciones de esta spec

| Intención | Parámetros |
|---|---|
| `ayuda` | — |
| `repetir` | — |
| `velocidad_voz` | `direccion`: `subir` \| `bajar` |
| `pausar_escucha` | — |
| `reanudar_escucha` | — |
| `cancelar` | — |
| `hora` | — |
| `fecha` | — |
| `desconocido` | — |

`hora` y `fecha` se reconocen en el asistente (reglas, sin estado) y se resuelven en el frontend con el reloj
del navegador (`describeTime` y `describeDate` en `frontend/src/commands/systemCommands.ts`), para respetar
la zona horaria del usuario y mantener el servicio sin estado (RNF-03).

## 3. Infraestructura local

`docker-compose.yml` en la raíz con: `postgres` (16), `redis` (7) y `assistant`. Cada servicio tiene
healthcheck. Los secretos se leen de `.env` (plantilla en `.env.example`, que sí se versiona).

## 4. Pruebas

| Tipo | Qué cubre | Herramienta |
|---|---|---|
| Unitarias | Normalizador y cada intención con al menos 2 frases (CA-04.1, CA-04.2, CA-05.1) | Pytest |
| Integración | Endpoint `/interpret` (200, 422) y `/health` | Pytest + TestClient |
| E2E | Activación, palabra "Raddan", respuesta hablada | Playwright (cuando exista el frontend) |
