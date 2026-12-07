# Instrucciones para la IA (flujo SDD)

Este proyecto se desarrolla con **Spec-Driven Development**. Las specs en `specs/` son la fuente de verdad.

## Antes de cualquier tarea
1. Lee `specs/constitucion.md` y respeta sus reglas.
2. Lee la spec relacionada en `specs/NNN-nombre/spec.md`.

## Cuando cambie una spec
1. Identifica qué cambió respecto al código actual (`git diff` sobre `specs/`).
2. Actualiza `plan.md` y `tasks.md` de esa spec.
3. Implementa el cambio en el código. No cambies comportamiento que la spec no pida.
4. Agrega o actualiza las pruebas que cubren cada criterio de aceptación afectado.
5. Corre las pruebas; si fallan, corrige antes de terminar.
6. Registra el cambio en `specs/historial.md` (fecha, spec, cambio, archivos, commit).

## Comandos
- Levantar todo: `docker compose up -d --build`
- Pruebas de un servicio Python: `cd services/<servicio>` y luego `pytest` (entorno en `.venv/` de la raíz)
- Lint de Python: `ruff check services/<servicio>`
- Frontend: `cd frontend` y luego `npm run dev`, `npm test`, `npm run lint`

## Prohibido
- Cambiar código funcional sin una spec que lo respalde.
- Subir secretos o claves al repositorio.
