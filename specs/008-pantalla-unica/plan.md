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
