# Spec 002: YouTube por voz

| Campo | Valor |
|---|---|
| Estado | Borrador |
| Versión | 1.0 |
| Fecha | 2026-12-07 |
| Depende de | `specs/constitucion.md`, `specs/001-nucleo-voz/spec.md` |

## 1. Objetivo

Que el usuario principal pueda buscar, elegir, reproducir y controlar videos de YouTube solo con la voz,
sin salir de la página de Raddan.

## 2. Contexto técnico

- La búsqueda usa la **API de datos de YouTube v3** (`search.list`). Cada búsqueda consume 100 unidades
  de una cuota gratuita de 10 000 unidades diarias: **unas 100 búsquedas por día para todo el sistema**.
- La reproducción usa el **reproductor incrustado oficial de YouTube** (IFrame Player API), que sí se
  puede controlar desde la página: reproducir, pausar, volumen, avanzar, etc.
- La cuota limitada obliga a una **caché compartida** (Redis) en el servicio de medios. Sin caché, el
  sistema dejaría de buscar con pocos usuarios.

## 3. Historias de usuario y criterios de aceptación

### HU-06: Buscar videos
**Como** usuario principal, **quiero** pedir videos diciendo lo que busco, **para** encontrar contenido sin escribir.

- **CA-06.1** Cuando el usuario dice "Raddan, busca videos de cocina peruana", se muestran los primeros
  5 resultados en tarjetas grandes y numeradas, y Raddan lee en voz alta el número y el título de cada uno.
- **CA-06.2** Frases equivalentes también funcionan: "pon videos de…", "quiero ver…", "busca en YouTube…".
- **CA-06.3** Si no hay resultados, Raddan dice "No encontré videos de [tema]. Prueba con otras palabras".

### HU-07: Elegir y reproducir
**Como** usuario principal, **quiero** elegir un video por su número, **para** no tener que decir el título completo.

- **CA-07.1** Cuando el usuario dice "pon el segundo", "reproduce el 2" o "el número dos", se reproduce
  ese video en el reproductor de la página.
- **CA-07.2** Cuando el usuario dice "Raddan, pon [tema]" (por ejemplo "pon música de Los Kjarkas"), se
  busca y se reproduce directamente el primer resultado.
- **CA-07.3** Si el número no existe ("pon el noveno" con 5 resultados), Raddan dice "Solo hay 5 videos. Elige del 1 al 5".

### HU-08: Controlar la reproducción
**Como** usuario principal, **quiero** controlar el video con la voz, **para** no depender de los botones del reproductor.

| Comando (ejemplos) | Intención | Resultado |
|---|---|---|
| "pausa", "detén el video" | `video_pausar` | Pausa |
| "continúa", "sigue", "play" | `video_reanudar` | Reanuda |
| "sube el volumen", "más fuerte" | `video_volumen_subir` | Sube 20 puntos (máximo 100) |
| "baja el volumen", "más bajo" | `video_volumen_bajar` | Baja 20 puntos (mínimo 0) |
| "silencia", "quita el sonido" | `video_silenciar` | Silencia o quita el silencio |
| "adelanta 30 segundos" | `video_adelantar` | Avanza N segundos (10 por defecto) |
| "retrocede 10 segundos" | `video_retroceder` | Retrocede N segundos (10 por defecto) |
| "siguiente video", "el siguiente" | `video_siguiente` | Reproduce el siguiente resultado de la lista |
| "video anterior" | `video_anterior` | Reproduce el resultado anterior |
| "pantalla completa" / "sal de pantalla completa" | `video_pantalla_completa` | Entra o sale del **modo cine**: el video ocupa toda la ventana (ver sección 6) |
| "cierra el video" | `video_cerrar` | Detiene y vuelve a la lista de resultados |

- **CA-08.1** Cada intención de la tabla se reconoce con al menos 2 frases distintas.
- **CA-08.2** Mientras el video suena, Raddan sigue escuchando la palabra de activación. Al detectarla,
  baja temporalmente el volumen del video al 20 % para oír mejor el comando, y después restaura **el
  volumen real que tenía el reproductor**, aunque el acompañante lo haya cambiado con el ratón.
- **CA-08.4** Los videos empiezan con volumen 60, para que la voz del usuario se distinga del video.
- **CA-08.5** Los comandos de volumen ("sube el volumen") parten del volumen real del reproductor.
- **CA-08.3** Si se da un comando de video sin video activo, Raddan dice "No hay ningún video reproduciéndose".

### HU-09: Saber qué está sonando
- **CA-09.1** Cuando el usuario dice "qué estoy viendo" o "cómo se llama este video", Raddan lee el
  título y el nombre del canal.

## 4. Requerimientos funcionales

| ID | Requerimiento | Historias |
|---|---|---|
| RF-07 | El servicio de medios expone `GET /media/youtube/search?q=` y devuelve hasta 5 resultados (id, título, canal, miniatura, duración) | HU-06 |
| RF-08 | Las búsquedas se guardan en caché (Redis) con la consulta normalizada como clave (minúsculas, sin tildes, sin palabras vacías) y una vigencia de 24 h | HU-06 |
| RF-09 | El servicio de asistente reconoce las intenciones de HU-06 a HU-09 y extrae sus parámetros (tema, número, segundos) | HU-06 a HU-09 |
| RF-10 | El frontend controla el reproductor incrustado de YouTube según la intención recibida | HU-07, HU-08 |
| RF-11 | El frontend mantiene la lista de resultados actual para "siguiente", "anterior" y "pon el N" | HU-07, HU-08 |

## 5. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-09 | Rendimiento | Búsqueda con acierto de caché: p95 < 100 ms. Sin caché: p95 < 1 500 ms | k6 |
| RNF-10 | Eficiencia | Tasa de aciertos de caché ≥ 70 % en una prueba de carga con consultas realistas | k6 + métricas de Redis |
| RNF-11 | Disponibilidad | Si se agota la cuota o falla la API, se sirve lo que haya en caché; si no hay nada, Raddan dice "YouTube no está disponible ahora, intenta más tarde" | Prueba de integración con la API simulada |
| RNF-12 | Protección de cuota | Máximo 20 búsquedas sin caché por usuario por día | Prueba de integración |
| RNF-13 | Seguridad | La clave de la API de YouTube solo existe en el backend, nunca en el frontend | Revisión de código + escaneo de secretos en CI |

## 6. Limitaciones del navegador

- **Pantalla completa:** la pantalla completa real del navegador solo se activa con un clic o una tecla,
  nunca por voz. Por eso "pantalla completa" usa un **modo cine** que hace ocupar al video toda la ventana.
  Con la ventana del navegador maximizada (o en modo kiosco, F11), el efecto es el mismo.
- **Reproducción automática:** igual que con la voz de Raddan (spec 001, sección 8), Chrome puede impedir
  que un video empiece con sonido si nadie tocó la página. Si el video no arranca en 3 segundos, Raddan
  muestra el botón "Toca la pantalla una vez" para el acompañante.

- **Micrófono y parlantes:** sin audífonos, el micrófono capta el audio del video casi tan fuerte como la
  voz del usuario, y el navegador no puede restarlo. Hallazgo de la prueba con usuario (2026-12-07): con
  audífonos el reconocimiento es correcto hablando a volumen normal; sin ellos hay que alzar la voz.
  **Se recomienda usar audífonos o un micrófono de diadema**, lo habitual en tecnología de asistencia.
  La pantalla de configuración lo indica al acompañante.

## 7. Fuera de alcance

- Iniciar sesión con la cuenta de YouTube del usuario, listas de reproducción o suscripciones.
- Comentarios, "me gusta" y subida de videos.
