# Plan técnico: Spec 008 (interfaz de una sola pantalla)

## 1. Diseño de la pantalla principal

```
┌───────────────────────────────────────────────┐
│ Raddan        ● Escuchando            Cuenta  │  barra superior (auto)
├───────────────────────────────────────────────┤
│                                               │
│                  ESCENARIO                    │  1fr, con overflow propio
│   espera │ videos │ video + lista │ internet  │
│   lectura (un párrafo) │ favoritos            │
│                                               │
├───────────────────────────────────────────────┤
│ Escuché "..."      │ Raddan: respuesta ...    │  respuesta (auto, alto máximo)
└───────────────────────────────────────────────┘
```

- `.screen.app` usa `height: 100dvh`, `grid-template-rows: auto minmax(0, 1fr) auto` y `overflow: hidden`.
  El documento nunca es más alto que la ventana (RNF-37).
- El **escenario** (`.stage`) es el único elemento que puede desplazarse; "baja" y "sube" llaman a
  `scrollBy` sobre él (RF-34). Su alto conocido lo da la fila `minmax(0, 1fr)`.
- La respuesta pone lo escuchado y lo respondido lado a lado y tiene un alto máximo con su propio
  desplazamiento, para que una respuesta larga de Wikipedia no empuje el escenario.
- El reproductor de YouTube sigue montado siempre en el mismo lugar del árbol (el controlador guarda una
  referencia a su contenedor); solo se oculta cuando no hay video. El modo cine no cambia.

## 2. Vistas del escenario (CA-25.2)

| Vista | Cuándo | Contenido |
|---|---|---|
| Lectura | panel `web` con lector abierto | Sitio, título, párrafo actual en letra grande, "Párrafo n de N" |
| Internet | panel `web` con resultados | 5 resultados en filas compactas; la descripción se corta en una línea |
| Video | hay un video cargado | Reproductor (izquierda) y lista compacta de resultados (derecha) |
| Videos | hay resultados y ningún video | 5 tarjetas en una fila |
| Favoritos | panel `favoritos` | Hasta 10 favoritos en dos columnas |
| Espera | nada de lo anterior | Orbe y cuatro ejemplos |

`WebPanel` pasa a ser `'youtube' | 'web' | 'favoritos'`. "Mis favoritos" pone el panel en `favoritos`;
buscar videos o en internet lo cambia. En `resolveInContext`, con el panel `favoritos`,
`youtube_reproducir_indice` se convierte en `favorito_abrir` (RF-35).

## 3. Intención `desplazar`

- **Reglas** (`SYSTEM_RULES`): "más abajo / más arriba", "baja / sube la página o la pantalla",
  "desplázate / desliza / ve hacia abajo o arriba", y "baja" o "sube" solos. Las reglas de volumen
  ("sube el volumen") y de letra ("letra más grande") van antes en el orden, así que no cambian (CA-26.4).
- **IA:** `desplazar` entra al catálogo de la spec 007 con el parámetro `direccion`.
- **Frontend:** `stage.scrollBy({ top: ±0.8 × clientHeight })`. Si ya está en el borde, responde
  `Ya estás al final` o `Ya estás al inicio` (CA-26.3).

## 4. Pantalla de inicio

Dos columnas en pantallas anchas: a la izquierda el orbe, el nombre y el lema; a la derecha la tarjeta
para el acompañante, con el texto resumido. Cabe en 1280 × 720.

## 5. Pruebas

| Archivo | Cubre |
|---|---|
| `services/assistant/tests/test_rule_parser.py` | RF-34, CA-26.1, CA-26.2, CA-26.4 |
| `services/assistant/tests/test_llm_catalog.py` | RF-34 (catálogo de la IA) |
| `frontend/src/commands/web.test.ts` | RF-35 (contexto de favoritos) |
| `frontend/e2e/layout.e2e.ts` | CA-25.1 a CA-25.5, RNF-37, RNF-38, CA-26.3 |

## 6. Versión 1.1: órbita en 3D, HUD y entrada con profundidad

- **Órbita (CA-25.6):** la escena tiene `perspective`; un plano inclinado (`rotateX`) lleva los anillos, las
  lunas y los cuatro ejemplos. Cada ejemplo gira en sentido contrario al plano con el mismo tiempo, así
  siempre mira de frente. Entran girando 4,5 s y se detienen (WCAG 2.2.2); solo las lunas siguen.
- **HUD alrededor del orbe:** anillos con marcas (`repeating-conic-gradient` recortado con `mask`),
  segmentos, un arco de color que acelera mientras Raddan piensa y dos anillos que giran en 3D. Todo con
  `aria-hidden`: el estado ya se anuncia en texto.
- **Tamaños desde la vista:** `.home` es un contenedor (`container: size`); el radio de la órbita y el
  tamaño del HUD salen de `cqw`/`cqh`, así cabe en 1280 × 720 y en 1366 × 768 sin desplazamiento.
- **Respaldo plano (CA-25.9):** una consulta de contenedor en `em` (que crecen con la letra) vuelve a la
  lista plana con letra grande o ventana angosta; también con alto contraste. Con "reducir movimiento" no
  hay animaciones.
- **Hallazgos al implementar:** una opacidad animada en el plano obliga a Chrome a aplanar el 3D (los
  textos se inclinaban); un fondo con `background-attachment: fixed` pintaba recuadros oscuros detrás de
  las capas 3D; y mientras giran, Chrome cuenta las capas 3D más grandes de lo que se ven, por eso la
  escena usa `overflow: clip` (la prueba de alto de pantalla lo detectó).
- **Tarjetas (CA-25.8):** animación `card-in` con `translateZ` y retraso por posición (`--i` desde
  `nth-child`), con `fill-mode: backwards` para no pisar el `hover`.

## 7. Versión 1.2: teléfonos

- **CA-25.10:** un bloque `@media (max-width: 640px)` pone todo en una columna: barra superior compacta en
  una fila, "Escuché" sobre la respuesta, resultados y favoritos en una columna, y la cabecera del modo
  lectura con sus botones en varias líneas. La pantalla de inicio empieza arriba y se desplaza con el dedo.
- **Columna de la cuadrícula:** `.screen.app` usa `grid-template-columns: minmax(0, 1fr)`; sin eso, la
  columna implícita crecía hasta el ancho mínimo de la barra superior y todo se salía por la derecha.
- **Video con su lista (también bajo 900 px):** el video pasa a la fila 1 y la lista o el texto a la fila
  2. Con `height: auto` y `aspect-ratio`, la fila se encogía por debajo del video y la lista lo tapaba
  (lo detectó la prueba E2E); por eso el video tiene un alto fijo de 16:9, con un máximo de 40vh.
- **RNF-43:** prueba E2E en 390 × 844 que mide el ancho de la página y del escenario, y que el video no
  tape la lista ni el texto.
- **Órbita en el teléfono:** una consulta de contenedor `(max-width: 48em) and (min-height: 24em)` (angosto
  pero alto) vuelve a mostrar el HUD y el plano de la órbita con las lunas en la primera fila de la escena,
  y deja los ejemplos quietos en la segunda. El orbe y la órbita usan `top`/`left: auto`, porque el 50 %
  de escritorio, con `position: relative`, los corría a la derecha. Con letra más grande, el `em` crece y
  vuelve la lista plana.
- **Colores apagados en el teléfono:** `<meta name="color-scheme" content="dark">` evita que el modo
  oscuro automático del navegador vuelva a pintar la página.
