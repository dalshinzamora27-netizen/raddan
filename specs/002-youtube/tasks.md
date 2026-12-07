# Tareas: Spec 002, YouTube por voz

## Servicio de medios
- [x] T-01 Estructura del servicio (FastAPI, `/health`, Dockerfile, CORS)
- [x] T-02 Normalización de consultas para la clave de caché (RF-08)
- [x] T-03 Adaptador HTTP de YouTube: búsqueda, duraciones y manejo de errores (RF-07, RNF-13)
- [x] T-04 `YouTubeSearchService`: caché de 24 h, respaldo `STALE` (RNF-11) y cuota por cliente (RNF-12)
- [x] T-05 Endpoint `GET /youtube/search` con cabecera `X-Cache`
- [x] T-06 Pruebas unitarias y de integración
- [x] T-07 Servicio en docker-compose y en el CI

## Asistente
- [x] T-08 Reglas de las intenciones de HU-06 a HU-09 con sus parámetros (RF-09)
- [x] T-09 Pruebas de cada intención con al menos 2 frases (CA-08.1)

## Frontend
- [x] T-10 Cliente HTTP del servicio de medios
- [x] T-11 Lógica pura de comandos de YouTube y sus pruebas (HU-07, HU-08, HU-09)
- [x] T-12 Controlador del reproductor con ducking (RF-10, CA-08.2)
- [x] T-13 Tarjetas de resultados numeradas, reproductor y modo cine (CA-06.1)
- [x] T-14 Detección de reproducción automática bloqueada
- [ ] T-15 Pruebas E2E con Playwright
