# Tareas: Spec 003, Búsqueda web y lectura en voz alta

## Servicio de medios
- [x] T-01 Modelos y errores del módulo web
- [x] T-02 Validación de URLs contra SSRF con pruebas de URLs maliciosas (RNF-14)
- [x] T-03 Extracción del texto principal, solo texto (RNF-15)
- [x] T-04 Descargador con límite de 5 s y 2 MB, redirecciones validadas y robots.txt (RNF-16, RNF-18)
- [x] T-05 Cliente de Wikipedia: resumen y búsqueda (RF-12)
- [x] T-06 Cliente de Brave Search, elegido si existe `BRAVE_API_KEY` (RF-13)
- [x] T-07 Servicio web con caché: 24 h resúmenes y búsquedas, 6 h páginas (RF-15)
- [x] T-08 Endpoints `/web/summary`, `/web/search`, `/web/read` con `X-Cache` (RF-12 a RF-14)

## Asistente
- [x] T-09 Reglas de HU-10 a HU-12 con su orden y pruebas (RF-16)

## Frontend
- [x] T-10 Cliente `api/web.ts`
- [x] T-11 Lógica pura `commands/web.ts` con pruebas (resultados, lectura, contexto)
- [x] T-12 Resultados web y modo lectura en pantalla, conectados al hook de voz

## Integración
- [x] T-13 `BRAVE_API_KEY` opcional en docker-compose y `.env.example`
- [x] T-14 Pruebas E2E (fase 4)
