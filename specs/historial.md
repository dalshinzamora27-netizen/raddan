# Historial de cambios de especificaciones

> Cada cambio pedido en una spec se registra aquí, del más reciente al más antiguo.
> Lo mantiene la IA al implementar cada cambio (ver `CLAUDE.md`).

| Fecha | Spec | Cambio solicitado | Archivos afectados | Commit / PR |
|---|---|---|---|---|
| 2026-12-07 | 004-usuarios | Implementación del frontend: pantalla de cuenta (registro, inicio y cierre de sesión con renovación automática del token), comandos de voz de favoritos, historial y preferencias con confirmación, registro de cada comando con su duración, panel de favoritos, modo alto contraste y pantalla de métricas con exportación CSV. Nueva tabla "Comandos de voz de esta spec" y CA-14.3, CA-15.5 y CA-15.6 | specs/004-usuarios/spec.md, tasks.md, services/assistant/app/domain/user_rules.py, frontend/src/api/, frontend/src/commands/account.ts, frontend/src/components/, frontend/src/hooks/useRaddan.ts, frontend/src/App.tsx, frontend/src/index.css | (este commit) |
| 2026-12-07 | 001-nucleo-voz | Nuevo CA-02.4: tras una pregunta de Raddan se puede responder sin decir "Raddan" durante 8 s | specs/001-nucleo-voz/spec.md, frontend/src/hooks/useRaddan.ts | (este commit) |
| 2026-12-07 | 004-usuarios | Plan, tareas e implementación del backend: servicio de usuarios (auth, preferencias, favoritos, historial, métricas, CSV), API Gateway (JWT, X-User-Id, rate limiting), réplica de lectura, migraciones con Alembic y tabla de comandos particionada. El frontend pasa a usar el gateway | specs/004-usuarios/plan.md, tasks.md, services/users/, services/gateway/, infra/postgres/, docker-compose.yml, .github/workflows/ci.yml, frontend/src/api/ | (este commit) |
| 2026-12-07 | 002-youtube | Segunda prueba con usuario: CA-08.2 restaura el volumen real del reproductor; nuevos CA-08.4 (volumen inicial 60) y CA-08.5 (comandos de volumen desde el volumen real); recomendación de audífonos (sección 6) | specs/002-youtube/spec.md, frontend/src/youtube/player.ts, frontend/src/hooks/useRaddan.ts, frontend/src/commands/youtube.ts, frontend/src/App.tsx | (este commit) |
| 2026-12-07 | 002-youtube | Corrección tras prueba con usuario: los comandos no funcionaban con el video sonando. Detección de "Raddan" en resultados parciales, cierre del comando por estabilidad (1,2 s) y texto "Oyendo…" en vivo | specs/002-youtube/plan.md, frontend/src/voice/, frontend/src/hooks/useRaddan.ts, frontend/src/App.tsx | (este commit) |
| 2026-12-07 | 002-youtube | Plan, tareas e implementación: servicio de medios (caché, STALE, cuota), intenciones de YouTube en el asistente y reproductor con ducking en el frontend | specs/002-youtube/plan.md, tasks.md, services/media/, services/assistant/app/domain/, frontend/src/, docker-compose.yml, .github/workflows/ci.yml | (este commit) |
| 2026-12-07 | 002-youtube | "Pantalla completa" pasa a ser modo cine y se documentan las limitaciones del navegador (sección 6) | specs/002-youtube/spec.md | (este commit) |
| 2026-12-07 | 001-nucleo-voz | Frontend del núcleo de voz (RF-01, RF-02, RF-04, RF-05, CA-05.2), CORS en el asistente y limitación de reproducción automática de voz en la sección 8 | specs/001-nucleo-voz/spec.md, tasks.md, frontend/, services/assistant/app/main.py, .github/workflows/ci.yml | (este commit) |
| 2026-12-07 | 001-nucleo-voz | Plan, tareas e implementación del servicio de asistente (RF-03, HU-04, HU-05) e infraestructura local | specs/001-nucleo-voz/plan.md, tasks.md, services/assistant/, docker-compose.yml, .github/workflows/ci.yml | (este commit) |
| 2026-12-07 | 005-whatsapp | Creación de la spec de mensajes por WhatsApp (prioridad baja) | specs/005-whatsapp/spec.md | — |
| 2026-12-07 | 004-usuarios | Creación de la spec de usuarios, favoritos, historial y métricas | specs/004-usuarios/spec.md | — |
| 2026-12-07 | 003-busqueda-web | Creación de la spec de búsqueda web y modo lectura | specs/003-busqueda-web/spec.md | — |
| 2026-12-07 | 002-youtube | Creación de la spec de YouTube por voz (búsqueda, reproducción, controles, caché) | specs/002-youtube/spec.md | — |
| 2026-12-07 | 001-nucleo-voz | Creación de la spec del núcleo de voz (problema, historias, RF, RNF, métricas) | specs/001-nucleo-voz/spec.md | — |
| 2026-12-07 | constitucion.md | Creación de la constitución del proyecto | specs/constitucion.md | — |
