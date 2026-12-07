# Spec 003: Búsqueda web y lectura en voz alta

| Campo | Valor |
|---|---|
| Estado | Borrador |
| Versión | 1.0 |
| Fecha | 2026-12-07 |
| Depende de | `specs/constitucion.md`, `specs/001-nucleo-voz/spec.md` |

## 1. Objetivo

Que el usuario principal pueda buscar información en internet, escuchar los resultados y **leer páginas
completas** solo con la voz, sin salir de Raddan.

## 2. Contexto técnico

- Por seguridad, el navegador no deja que Raddan muestre ni controle la mayoría de sitios dentro de su página.
- Solución: **modo lectura**. El servicio de medios descarga la página elegida, extrae el texto principal
  (título, párrafos, sin anuncios ni menús) y Raddan lo muestra en letra grande y lo lee en voz alta.
  Así el usuario sí "navega" internet por voz, aunque sea en una vista simplificada.
- Para preguntas del tipo "qué es…" o "quién fue…", se usa el resumen de **Wikipedia en español** (API
  gratuita), que da una respuesta corta y confiable.
- Para búsquedas generales, se usa una API de búsqueda web (por ejemplo Brave Search API).

## 3. Historias de usuario y criterios de aceptación

### HU-10: Preguntas rápidas
**Como** usuario principal, **quiero** hacer preguntas y escuchar una respuesta corta, **para** informarme sin leer páginas enteras.

- **CA-10.1** Cuando el usuario dice "Raddan, qué es la fotosíntesis" o "quién fue José María Arguedas",
  Raddan lee el resumen de Wikipedia (máximo 3 oraciones) y dice la fuente.
- **CA-10.2** Si Wikipedia no tiene el tema, Raddan hace una búsqueda web normal (HU-11).

### HU-11: Buscar en internet
**Como** usuario principal, **quiero** buscar cualquier tema, **para** encontrar páginas como lo haría con Google.

- **CA-11.1** Cuando el usuario dice "busca en internet horarios de buses a Lima", se muestran los
  primeros 5 resultados numerados y Raddan lee el número, el título y el sitio de cada uno.
- **CA-11.2** "Lee más resultados" muestra y lee los 5 siguientes.

### HU-12: Abrir y leer una página
**Como** usuario principal, **quiero** abrir un resultado y que Raddan me lo lea, **para** consumir el contenido sin ratón.

- **CA-12.1** Cuando el usuario dice "abre el tercero", la página se muestra en modo lectura y Raddan
  empieza a leer el título y el primer párrafo.
- **CA-12.2** Comandos de lectura:

| Comando (ejemplos) | Intención | Resultado |
|---|---|---|
| "sigue leyendo", "continúa" | `lectura_continuar` | Lee el siguiente párrafo |
| "para", "detente" | `lectura_pausar` | Deja de leer |
| "vuelve a leer", "repite el párrafo" | `lectura_repetir` | Repite el párrafo actual |
| "lee desde el principio" | `lectura_inicio` | Vuelve al primer párrafo |
| "resúmelo" | `lectura_resumir` | Lee los 3 primeros párrafos (con IA en el futuro) |
| "vuelve a los resultados" | `lectura_volver` | Regresa a la lista de resultados |

- **CA-12.3** Si no se puede extraer el texto de la página (requiere login, solo tiene video, bloquea
  descargas), Raddan dice "No puedo leer esa página. Elige otro resultado".

## 4. Requerimientos funcionales

| ID | Requerimiento | Historias |
|---|---|---|
| RF-12 | `GET /media/web/summary?q=` devuelve el resumen de Wikipedia en español, o 404 si no existe | HU-10 |
| RF-13 | `GET /media/web/search?q=&page=` devuelve 5 resultados (título, URL, sitio, descripción) | HU-11 |
| RF-14 | `GET /media/web/read?url=` devuelve el título y la lista de párrafos del texto principal de la página | HU-12 |
| RF-15 | Resúmenes, búsquedas y páginas leídas se guardan en caché (Redis): 24 h para búsquedas y resúmenes, 6 h para páginas | HU-10 a HU-12 |
| RF-16 | El servicio de asistente reconoce las intenciones de HU-10 a HU-12 | HU-10 a HU-12 |

## 5. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-14 | Seguridad (SSRF) | `read` solo acepta URLs `http`/`https` públicas; rechaza IPs privadas, `localhost` y direcciones internas de la nube | Pruebas unitarias con URLs maliciosas |
| RNF-15 | Seguridad | El texto extraído se limpia: nunca se inyecta HTML de terceros en la página de Raddan | Prueba unitaria + revisión de código |
| RNF-16 | Rendimiento | `read` corta la descarga a los 5 s y a los 2 MB | Prueba de integración |
| RNF-17 | Rendimiento | Respuestas con caché: p95 < 100 ms | k6 |
| RNF-18 | Buen uso | El descargador se identifica con un User-Agent propio y respeta `robots.txt` | Prueba unitaria |

## 6. Fuera de alcance

- Mostrar la página original con su diseño, rellenar formularios o iniciar sesión en otros sitios.
- Controlar sitios externos (requiere una extensión de navegador: trabajo futuro).
