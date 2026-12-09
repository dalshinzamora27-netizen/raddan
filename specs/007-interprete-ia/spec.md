# Spec 007: Intérprete inteligente con IA y circuit breaker

| Campo | Valor |
|---|---|
| Estado | Implementada |
| Versión | 1.1 |
| Fecha | 2026-12-09 |
| Depende de | `specs/constitucion.md`, `specs/001-nucleo-voz/spec.md` (RF-03, ADR-05) |

## 1. Problema

Las reglas del servicio de asistente entienden frases con una forma fija ("pon el video 2", "busca
videos de cumbia"). Cuando el usuario lo dice de otra manera ("me gustaría escuchar algo de Los
Kjarkas", "no te escucho bien, más fuerte"), Raddan responde "No entendí" y el usuario debe repetir.
Eso baja la **autonomía** (comandos entendidos al primer intento, meta ≥ 85 %, spec 001 sección 7).

La constitución (sección 4) ya prevé "añadir un modelo de IA, con las reglas como respaldo".

## 2. Solución

Un segundo intérprete basado en un modelo de lenguaje (Claude, de Anthropic) que solo se usa cuando
las reglas no entienden la frase. Si la IA falla, tarda o no está configurada, Raddan sigue
funcionando solo con reglas (principio 6, degradación elegante). Un **circuit breaker** evita seguir
llamando a la IA mientras está caída.

## 3. Historias de usuario y criterios de aceptación

### HU-21: Entender frases dichas de otra forma
**Como** usuario principal, **quiero** que Raddan entienda lo que pido aunque no use las palabras exactas,
**para** no tener que repetir el comando.

- **CA-21.1** Si las reglas reconocen la frase, se usa su resultado y **no** se llama a la IA (sin costo ni latencia extra).
- **CA-21.2** Si las reglas devuelven `desconocido` y la IA está activa, se pregunta a la IA y su intención
  se devuelve con el mismo contrato de RF-03 (`intencion`, `parametros`, `confianza`).
- **CA-21.3** La IA solo puede devolver intenciones del catálogo permitido (sección 4). Cualquier otra
  intención, un parámetro con tipo o valor inválido, o una confianza menor a 0.6 se convierte en `desconocido`.
- **CA-21.4** La IA nunca devuelve intenciones destructivas ni confirmaciones (`favorito_borrar`,
  `historial_borrar`, `confirmar_si`, `confirmar_no`): esas solo se aceptan con frases exactas de las reglas.
- **CA-21.5** La misma frase no se vuelve a enviar a la IA durante 24 horas: su resultado se guarda en Redis.

### HU-22: Seguir funcionando si la IA falla
**Como** usuario principal, **quiero** que Raddan siga respondiendo aunque el servicio de IA falle,
**para** no quedarme sin asistente.

- **CA-22.1** Si no hay `ANTHROPIC_API_KEY`, Raddan funciona solo con reglas, sin errores.
- **CA-22.2** Si la IA tarda más del tiempo límite (4 s por defecto) o responde con error, la respuesta es
  la de las reglas (`desconocido`) y el endpoint responde 200.
- **CA-22.3** Tras 3 fallos dentro de 60 s, el circuito se **abre**: durante 30 s no se llama a la IA.
- **CA-22.4** Pasados los 30 s, el circuito queda **medio abierto**: solo una petición de prueba llama a la IA.
  Si funciona, el circuito se **cierra**; si falla, vuelve a abrirse otros 30 s.
- **CA-22.5** El estado del circuito vive en Redis, así que todas las réplicas lo comparten (RNF-03).
  Si Redis no responde, no se llama a la IA.
- **CA-22.6** `GET /health` informa el estado del intérprete de IA: `desactivado`, `cerrado`, `abierto` o `medio_abierto`.

## 4. Catálogo de intenciones permitidas para la IA

Todas las intenciones de las specs 001 a 004, **menos** las de CA-21.4. Parámetros válidos:

| Parámetro | Tipo | Intenciones |
|---|---|---|
| `tema` | texto (1 a 200 caracteres) | `youtube_buscar`, `youtube_reproducir`, `web_buscar`, `web_pregunta` |
| `indice` | entero 1 a 50 | `youtube_reproducir_indice`, `favorito_abrir` |
| `segundos` | entero 1 a 3600 | `video_adelantar`, `video_retroceder` |
| `direccion` | `subir` o `bajar` | `velocidad_voz`, `preferencia_texto` |
| `accion` | `entrar` o `salir` | `video_pantalla_completa` |
| `activar` | `si` o `no` | `preferencia_contraste` |
| `valor` | entero 0 a 100 | `preferencia_volumen` |

## 5. Requerimientos

| ID | Requerimiento | Historias | Verificación |
|---|---|---|---|
| RF-28 | El servicio de asistente combina reglas e IA: reglas primero, IA solo para `desconocido` | HU-21 | Prueba unitaria |
| RF-29 | La salida de la IA se valida contra el catálogo y los tipos de la sección 4 | HU-21 | Prueba unitaria |
| RF-30 | Circuit breaker compartido en Redis con estados cerrado, abierto y medio abierto | HU-22 | Prueba unitaria |
| RNF-31 | Costo: la IA no se llama para frases que las reglas ya entienden ni para frases repetidas (caché 24 h) | HU-21 | Prueba unitaria (CA-21.1, CA-21.5) |
| RNF-32 | Latencia: la llamada a la IA tiene un límite de 4 s y no se reintenta | HU-22 | Prueba unitaria y evaluación real: ninguna frase supera 4 s |
| RNF-33 | Privacidad: a la IA solo se envía el texto del comando, nunca datos de la cuenta | HU-21 | Prueba unitaria de la petición enviada |
| RNF-34 | Seguridad: la clave de la API va solo en variables de entorno | HU-22 | Revisión: `.env` está en `.gitignore` y la clave se lee de `ANTHROPIC_API_KEY` |

## 6. Modelo por defecto y evaluación con la API real

El modelo por defecto es **Claude Haiku 5.5** (`claude-haiku-5-5`); se puede cambiar con `ANTHROPIC_MODEL`.
La decisión se tomó con la evaluación de la tarea T-10 (`services/assistant/scripts/evaluar_ia.py`):
40 frases dichas de otra forma, de las que 24 no las entienden las reglas y llegan a la IA.

| Modelo | Aciertos de la IA | Mediana | p95 | Costo por frase |
|---|---|---|---|---|
| Haiku 5.5 | 24 de 24 | 830 ms | 1 553 ms | 0,00024 USD |
| Opus 5.5 | 24 de 24 | 1 866 ms | 3 447 ms | 0,0094 USD |

Los dos aciertan igual, pero Haiku responde en menos de la mitad del tiempo, queda lejos del límite de
4 s de RNF-32 y cuesta unas 40 veces menos. Con la IA, el sistema entiende al primer intento el 92,5 % de
las 40 frases (meta de autonomía ≥ 85 %, spec 001); solo con reglas, el 45 %.
