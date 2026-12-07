# Plan técnico: Spec 002, YouTube por voz

## 1. Reparto de responsabilidades

| Parte | Dónde vive |
|---|---|
| Intenciones de YouTube y extracción de parámetros (RF-09) | Servicio de asistente: nuevas reglas en `app/domain/youtube_rules.py` |
| Búsqueda con caché y protección de cuota (RF-07, RF-08, RNF-09 a RNF-13) | **Nuevo servicio de medios**: `services/media/` |
| Reproductor y controles (RF-10, RF-11) | Frontend: `src/youtube/player.ts` (IFrame Player API) y `src/commands/youtube.ts` (lógica pura) |

## 2. Servicio de medios

### Contrato

`GET /youtube/search?q=<tema>` (1 a 200 caracteres)

```json
{
  "consulta": "cocina peruana",
  "resultados": [
    { "id": "abc123", "titulo": "Ceviche clásico", "canal": "Cocina Fácil",
      "miniatura": "https://i.ytimg.com/...", "duracion_segundos": 512 }
  ]
}
```

- Cabecera `X-Cache`: `HIT` (caché vigente), `MISS` (se consultó YouTube) o `STALE` (caché vencida servida
  porque YouTube falló o se agotó la cuota). La usan las pruebas k6 para medir la tasa de aciertos (RNF-10).
- `429` si el cliente superó 20 búsquedas sin caché en el día y no hay caché (RNF-12).
- `503` si YouTube no responde y no hay caché (RNF-11).
- El cliente se identifica con la cabecera `X-User-Id` (la pondrá el gateway, spec 004) o, mientras tanto, por IP.

### Caché (RF-08)

- Clave: `yt:search:<consulta normalizada>`. Normalizar = minúsculas, sin tildes, sin signos, sin palabras
  vacías ("de", "la", "videos"…). Así "Videos de Cocina Peruana" y "cocina peruana" comparten entrada.
- Valor: JSON con `stored_at` y `results`. Se guarda 7 días, pero solo se considera **vigente 24 h**;
  entre 24 h y 7 días se usa únicamente como respaldo (`STALE`).
- Cuota: contador `yt:quota:<cliente>:<AAAAMMDD>` con `INCR` y expiración de 1 día.

### Diseño interno (hexagonal)

```
routers/youtube.py → domain/youtube_search.py (YouTubeSearchService) → adapters/youtube_api.py (HTTP)
                                                                      → Redis
```

`YouTubeClient` es una interfaz: en producción `HttpYouTubeClient` (httpx); en las pruebas, un cliente falso.
La búsqueda pide `videoEmbeddable=true` para que todos los resultados se puedan reproducir en la página, y
una segunda llamada barata (`videos.list`, 1 unidad) para las duraciones.

## 3. Asistente: nuevas intenciones

| Intención | Parámetros | Ejemplo |
|---|---|---|
| `youtube_buscar` | `tema` | "busca videos de cocina peruana" |
| `youtube_reproducir` | `tema` | "pon música de Los Kjarkas" |
| `youtube_reproducir_indice` | `indice` (int) | "pon el segundo" |
| `video_pausar`, `video_reanudar` | — | "pausa", "continúa" |
| `video_volumen_subir`, `video_volumen_bajar`, `video_silenciar` | — | "sube el volumen" |
| `video_adelantar`, `video_retroceder` | `segundos` (int, 10 por defecto) | "adelanta 30 segundos", "retrocede un minuto" |
| `video_siguiente`, `video_anterior` | — | "siguiente video" |
| `video_pantalla_completa` | `accion`: `entrar` \| `salir` | "pantalla completa" |
| `video_cerrar` | — | "cierra el video" |
| `video_info` | — | "qué estoy viendo" |

**Orden de las reglas:** `youtube_buscar` primero (para que "busca videos de ayuda" no active `ayuda`),
luego las del sistema, los controles, `youtube_reproducir_indice` y al final `youtube_reproducir`, que es la
más general ("pon <lo que sea>").

## 4. Frontend

- `commands/youtube.ts`: funciones puras que, dada una intención y el estado (resultados, video actual,
  volumen), devuelven qué decir, el nuevo estado y la acción para el reproductor. Se prueban con Vitest.
- `youtube/player.ts`: controla el reproductor oficial. Maneja el **"ducking"** (CA-08.2): al oír "Raddan"
  baja el volumen al 20 % y lo restaura después, sin perder el volumen que el usuario eligió.
- Modo cine: una clase CSS que fija el reproductor a toda la ventana.
- **Comandos con el video sonando** (hallazgo de la primera prueba con usuario): el reconocimiento del
  navegador cierra una frase solo cuando hay silencio, y con un video sonando nunca lo hay. Solución:
  1. Se usan resultados parciales (`interimResults`): "Raddan" se detecta mientras el usuario aún habla
     y el ducking empieza en ese momento, no al final de la frase.
  2. Si hay un video reproduciéndose y lo dicho tras "Raddan" no cambia durante 1,2 s, el comando se da
     por terminado. Cuando llega la frase final del navegador, se descarta para no ejecutarla dos veces.
  3. La pantalla muestra en vivo lo que Raddan está oyendo ("Oyendo…").
