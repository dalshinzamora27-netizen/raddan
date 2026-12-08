# Constitución del proyecto Raddan

> Reglas fijas del proyecto. Toda spec, plan y línea de código debe respetarlas.
> Cambiar este archivo es una decisión de arquitectura y debe registrarse en `specs/historial.md`.

## 1. Propósito

Raddan es un asistente web controlado por voz para personas que no pueden usar mouse ni teclado.
Permite buscar y reproducir videos, buscar información en internet y escucharla, y enviar mensajes,
solo hablando y sin salir de la página.

## 2. Principios

1. **La spec es la fuente de verdad.** El código se deriva de las specs. Ningún cambio funcional se hace
   en el código sin que primero exista en una spec.
2. **Desarrollo guiado por especificación (SDD) con IA.** Un cambio en una spec lo implementa la IA, que
   actualiza el plan, las tareas, el código y las pruebas, y registra el cambio en el historial.
3. **Accesibilidad primero.** Toda función debe poder usarse solo con la voz y responder también con voz.
   Se sigue WCAG 2.1 nivel AA.
4. **Ninguna función sin prueba.** Cada criterio de aceptación tiene al menos una prueba automática.
5. **Diseñado para escalar.** Los servicios no guardan estado en memoria, así que se pueden replicar.
6. **Degradación elegante.** Si un servicio externo falla (YouTube, búsqueda, IA), Raddan lo informa por
   voz y sigue funcionando en lo demás.

## 3. Stack tecnológico

| Capa | Tecnología |
|---|---|
| Frontend | React + Vite + TypeScript, servido como estático desde una CDN |
| Voz | Web Speech API (reconocimiento y síntesis), idioma `es-PE` / `es-ES` |
| Backend | Python 3.11 + FastAPI (asíncrono) |
| Base de datos | PostgreSQL |
| Caché y rate limiting | Redis |
| Contenedores | Docker + docker-compose |
| CI/CD | GitHub Actions |
| DNS / CDN | Cloudflare |
| Pruebas | Pytest (backend), Vitest (frontend), Playwright (E2E), k6 (carga) |

## 4. Arquitectura

- **API Gateway** (FastAPI): punto de entrada único; autenticación (JWT), rate limiting y enrutamiento.
- **Servicio de usuarios**: registro, inicio de sesión, preferencias, favoritos e historial de comandos.
- **Servicio de asistente**: convierte texto hablado en una intención estructurada
  (por ejemplo `{"accion": "reproducir", "objetivo": "video", "indice": 2}`).
  Primero usa reglas; la arquitectura queda preparada para añadir un modelo de IA, con las reglas como respaldo.
- **Servicio de medios**: búsqueda en YouTube y búsqueda web, con caché en Redis
  (justificación: la cuota gratuita de la API de YouTube permite unas 100 búsquedas al día).

Los servicios se comunican por HTTP/JSON. Cada contrato de API se define en OpenAPI antes de implementarse.

## 5. Convenciones

- Código, variables y commits en inglés; specs, documentación e interfaz en español.
- Commits con el formato Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Cada spec vive en `specs/NNN-nombre/` con `spec.md`, `plan.md` y `tasks.md`.
- Los identificadores HU, CA, RF y RNF son únicos en todo el proyecto: una spec nueva continúa desde el
  número más alto ya usado en cualquier otra spec, aunque esa spec siga pendiente.
- Las claves y secretos van solo en variables de entorno, nunca en el repositorio.
