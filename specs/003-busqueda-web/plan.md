# Plan técnico: Spec 003, Búsqueda web y lectura en voz alta

## 1. Reparto de responsabilidades

| Parte | Dónde vive |
|---|---|
| Intenciones de HU-10 a HU-12 (RF-16) | Servicio de asistente: `app/domain/web_rules.py` |
| Resumen, búsqueda y lectura de páginas con caché (RF-12 a RF-15, RNF-14 a RNF-18) | Servicio de medios: nuevo módulo web |
| Lista de resultados, modo lectura y lectura por párrafos | Frontend: `src/api/web.ts`, `src/commands/web.ts` (lógica pura), `src/components/` |

## 2. Servicio de medios

### Contratos

`GET /web/summary?q=` (RF-12): resumen de Wikipedia en español, o `404`.

```json
{ "titulo": "Fotosíntesis", "extracto": "La fotosíntesis es…", "url": "https://es.wikipedia.org/wiki/Fotos%C3%ADntesis",
  "fuente": "Wikipedia" }
```

`GET /web/search?q=&page=` (RF-13), `page` de 1 a 10:

```json
{ "consulta": "horarios de buses a lima", "pagina": 1, "proveedor": "brave",
  "resultados": [ { "titulo": "…", "url": "https://…", "sitio": "cruzdelsur.com.pe", "descripcion": "…" } ] }
```

`GET /web/read?url=` (RF-14):

```json
{ "titulo": "…", "url": "https://…", "sitio": "es.wikipedia.org", "parrafos": ["…", "…"] }
```

Errores: `400` URL no permitida (RNF-14), `422` página que no se puede leer (CA-12.3), `503` proveedor caído y
sin caché. Todas las respuestas llevan `X-Cache: HIT | MISS` como en la spec 002.

### Proveedores (patrón Strategy)

- **Resumen:** API de Wikipedia (`action=query`, `generator=search`, `prop=extracts`, `exsentences=3`). Una sola
  llamada busca el artículo más relevante y devuelve sus 3 primeras oraciones en texto plano. Se descartan las
  páginas de desambiguación. Así se cumple CA-10.1 aunque el usuario no diga el título exacto.
- **Búsqueda web:** interfaz `WebSearchClient` con dos implementaciones:
  - `BraveSearchClient` (Brave Search API) si existe la variable `BRAVE_API_KEY`.
  - `WikipediaSearchClient` (búsqueda de Wikipedia) si no hay clave. Así el proyecto funciona sin cuentas de
    pago y en las pruebas; el campo `proveedor` dice cuál respondió.

### Lectura de páginas

1. **Validación de la URL (RNF-14, SSRF):** solo `http`/`https`, puertos 80 y 443, sin usuario/contraseña en la
   URL, y el nombre se resuelve por DNS: si **cualquiera** de sus IP es privada, de loopback, link-local
   (incluye `169.254.169.254`, metadatos de la nube), multicast, reservada o no especificada, se rechaza.
   También se rechazan `localhost` y los nombres `*.internal` / `*.local`.
2. **Redirecciones manuales:** como máximo 3, y cada destino se vuelve a validar (una página pública no puede
   redirigir a una IP interna).
3. **robots.txt (RNF-18):** se consulta con el User-Agent propio `RaddanBot/1.0`; si prohíbe la ruta, `422`.
4. **Límites (RNF-16):** tiempo total 5 s y descarga cortada a 2 MB; solo `text/html`.
5. **Extracción (RNF-15):** BeautifulSoup elimina `script`, `style`, `nav`, `header`, `footer`, `aside`,
   `form`, etc.; toma `<article>` o `<main>` si existen y conserva los párrafos de 40 caracteres o más. La
   respuesta contiene **solo texto**; el frontend lo pinta como texto (React escapa todo), nunca como HTML.
6. Si quedan menos de 1 párrafo útil, `422` con el mensaje de CA-12.3.

**Riesgo residual documentado:** entre la validación DNS y la conexión, un atacante con DNS propio podría
cambiar la IP (DNS rebinding). Se mitiga con la validación en cada redirección y porque el servicio de medios
no tiene acceso a la base de datos ni secretos en la red interna más allá de Redis; la mitigación completa
(fijar la IP validada en la conexión) queda como mejora.

### Caché (RF-15)

| Clave | Vigencia |
|---|---|
| `web:summary:<consulta normalizada>` | 24 h |
| `web:search:<proveedor>:<consulta normalizada>:<página>` | 24 h |
| `web:page:<sha256 de la URL>` | 6 h |

También se guardan en caché los "no encontrado" del resumen (marcador vacío), para no repetir la llamada.

## 3. Asistente: nuevas intenciones

| Intención | Parámetros | Ejemplos |
|---|---|---|
| `web_pregunta` | `tema` | "qué es la fotosíntesis", "quién fue José María Arguedas", "qué significa ayni" |
| `web_buscar` | `tema` | "busca en internet horarios de buses a Lima", "busca información sobre…", "busca recetas de ceviche" |
| `web_mas_resultados` | — | "lee más resultados", "más resultados" |
| `lectura_continuar` | — | "sigue leyendo", "lee el siguiente párrafo" |
| `lectura_pausar` | — | "para", "deja de leer" |
| `lectura_repetir` | — | "vuelve a leer", "repite el párrafo" |
| `lectura_inicio` | — | "lee desde el principio" |
| `lectura_resumir` | — | "resúmelo" |
| `lectura_volver` | — | "vuelve a los resultados" |

**Orden:** las de lectura y `web_buscar` explícito ("en internet") van antes de YouTube y del sistema
("repite el párrafo" no debe ser `repetir`, "regresa a los resultados" no debe ser `video_retroceder`).
`web_pregunta` va después de las del sistema ("qué hora es" sigue siendo `hora`). El "busca <tema>" genérico
va al final, solo si nada más coincidió ("busca videos de…" sigue siendo YouTube).

### Frases que dependen del contexto

El asistente no guarda estado (RNF-03), así que el frontend decide según lo que hay en pantalla
(función pura `resolveInContext` en `commands/web.ts`):

| Lo que dice el asistente | Contexto | Se ejecuta |
|---|---|---|
| `youtube_reproducir_indice` ("abre el tercero") | La última lista mostrada es de la web | Abrir el resultado web N |
| `video_reanudar` ("continúa", "sigue") | Hay una página abierta y ningún video sonando | `lectura_continuar` |
| `video_pausar` / `cancelar` | Raddan está leyendo una página | `lectura_pausar` |
| `lectura_pausar` ("para") | No hay página abierta y hay un video | `video_pausar` |
| `video_siguiente` / `video_anterior` | Hay una página abierta y ningún video | Siguiente / anterior párrafo |

## 4. Frontend

- `api/web.ts`: `getSummary` (404 → `null`), `searchWeb`, `readPage`.
- `commands/web.ts`: textos y lógica pura (describir resultados, mover el párrafo actual, resolver el contexto).
- Flujo de pregunta (CA-10.1 y CA-10.2): resumen de Wikipedia → si no hay, búsqueda web.
- Lectura: un párrafo por comando; el párrafo actual se resalta y se desplaza a la vista. "Resúmelo" lee los
  3 primeros párrafos juntos.
- Al abrir una página se ocultan los resultados de YouTube y viceversa; el video que suena no se detiene.
- "Para" y "deja de leer" interrumpen a Raddan a mitad de un párrafo (se aceptan aunque esté hablando, como
  "cancela" en CA-03.3).
- Los textos largos se dicen por frases encadenadas: las voces en línea de Chrome se cortan tras unos 15 s de
  habla continua.
- Un favorito de tipo `pagina` abre el modo lectura (spec 004, CA-15.1 y CA-15.3).
