# Spec 008: Interfaz de una sola pantalla y desplazamiento por voz

| Campo | Valor |
|---|---|
| Estado | Implementada |
| Versión | 1.2 |
| Fecha | 2026-12-15 |
| Depende de | `specs/constitucion.md` (principio 3), specs 001 a 004 (pantallas y comandos), spec 006 (pruebas E2E) |

## 1. Problema

El usuario principal no puede usar el ratón ni el teclado, así que **no puede desplazar la página**. En la
versión anterior, el contenido de todas las pantallas era más alto que la ventana: en una laptop de
1366 × 768, el modo lectura medía unas tres pantallas y el video podía quedar fuera de la vista. Ningún
comando de voz permitía bajar o subir, lo que contradice el principio 3 de la constitución ("toda función
debe poder usarse solo con la voz"). La auditoría automática de accesibilidad no lo detectaba, porque no
mide si el contenido cabe en la ventana.

## 2. Solución

1. **Una sola pantalla:** la pantalla principal ocupa exactamente la ventana. Arriba, la barra con el
   estado; abajo, lo que Raddan escuchó y respondió; en medio, un **escenario** que muestra una sola cosa
   según lo que el usuario esté haciendo.
2. **Desplazamiento por voz como respaldo:** si el contenido del escenario no cabe (por ejemplo, con la
   letra agrandada por voz), "baja" y "sube" lo mueven.

## 3. Historias de usuario y criterios de aceptación

### HU-25: Ver todo sin desplazarme
**Como** usuario principal, **quiero** que todo lo que necesito esté siempre a la vista, **para** no
depender de nadie que mueva la página por mí.

- **CA-25.1** Con el tamaño de letra por defecto, en ventanas de 1280 × 720 o mayores, la pantalla de
  inicio y la pantalla principal no tienen desplazamiento de página en ninguna de sus vistas: espera,
  resultados de videos, video en reproducción, resultados de internet, modo lectura y favoritos.
- **CA-25.2** El escenario muestra una sola vista, con esta prioridad: modo lectura o resultados de
  internet; video en reproducción; resultados de videos; favoritos; espera.
- **CA-25.3** Con un video en reproducción, el video y la lista de resultados se ven juntos: el video a la
  izquierda y la lista numerada a la derecha.
- **CA-25.4** En el modo lectura se muestra **un párrafo a la vez**, con letra grande y el aviso
  "Párrafo n de N".
- **CA-25.5** Los favoritos aparecen en el escenario al pedirlos ("mis favoritos"). Mientras están en
  pantalla, "abre el tercero" abre el favorito 3.
- **CA-25.6** La vista de espera muestra el orbe y cuatro ejemplos de comandos. La lista completa se pide
  por voz ("ayuda") y el historial, con "¿qué hice hoy?". *(v1.1)* Los ejemplos se muestran en una
  **órbita en 3D** alrededor del orbe: entran girando y **se detienen en menos de 5 s** para poder leerlos
  (WCAG 2.2.2); solo siguen girando pequeñas lunas decorativas, sin texto. Alrededor del orbe hay anillos
  decorativos de estilo HUD (marcas, segmentos, un arco de color y dos anillos que giran en 3D); el arco
  gira más rápido mientras Raddan piensa.
- **CA-25.8** *(v1.1)* Las tarjetas de resultados, de internet y de favoritos aparecen con profundidad, una
  tras otra, en menos de 1 s.
- **CA-25.9** *(v1.1)* Con "reducir movimiento" activado en el sistema no hay animaciones; con alto
  contraste, o si la órbita no cabe (letra grande o ventana angosta), los ejemplos se muestran como una
  lista plana, igual que en la versión 1.0.
- **CA-25.10** *(v1.2)* En un teléfono (ventana de hasta 640 px de ancho), todo va en una sola columna: la
  barra superior ocupa una fila; "Escuché" y la respuesta de Raddan van uno debajo del otro; el video va
  arriba y la lista o el texto debajo, sin que nada se encime ni se salga a los costados. En espera, el
  orbe conserva sus anillos y la órbita en 3D con sus lunas, y los ejemplos se muestran quietos debajo,
  donde se pueden leer. La pantalla de inicio para el acompañante puede desplazarse con el dedo. La página
  declara que ya es oscura, para que el navegador del teléfono no la vuelva a pintar con su propio modo
  oscuro.
- **CA-25.7** Los párrafos de más de 400 caracteres se dividen en fragmentos que terminan al final de una
  oración (o, si una sola oración es más larga, entre palabras). Cada fragmento se muestra y se lee como un
  párrafo, así cabe en la pantalla y no es demasiado largo para escucharlo de una vez.

### HU-26: Mover el contenido con la voz
**Como** usuario principal, **quiero** decir "baja" o "sube", **para** ver lo que no cabe en la pantalla.

- **CA-26.1** "Baja", "más abajo", "baja la página" o "desplázate hacia abajo" mueven el escenario hacia
  abajo el 80 % de su alto, y Raddan confirma con "Bajé", como confirma los demás controles.
- **CA-26.2** "Sube", "más arriba", "sube la página" o "desplázate hacia arriba" lo mueven hacia arriba,
  y Raddan confirma con "Subí".
- **CA-26.3** Si ya no hay más contenido en esa dirección, Raddan lo dice: "Ya estás al final" o "Ya estás
  al inicio".
- **CA-26.4** "Sube el volumen" y "baja el volumen" siguen controlando el video, y "letra más grande"
  sigue cambiando la letra: el desplazamiento no les quita esas frases.

## 4. Requerimientos

| ID | Requerimiento | Historias | Verificación |
|---|---|---|---|
| RF-33 | La pantalla principal ocupa la ventana: barra superior, escenario y respuesta, sin desplazamiento de página | HU-25 | Prueba E2E |
| RF-34 | Intención `desplazar` con el parámetro `direccion` (`subir` o `bajar`), en las reglas y en el catálogo de la IA | HU-26 | Prueba unitaria |
| RF-35 | Panel de favoritos en el escenario; con él en pantalla, el número elegido abre ese favorito | HU-25 | Prueba unitaria y E2E |
| RNF-37 | Sin desplazamiento de página en 1280 × 720 y 1366 × 768 con la letra por defecto, en todas las vistas de CA-25.1 | HU-25 | Prueba E2E que mide el alto del documento |
| RNF-43 | *(v1.2)* En 390 × 844 (teléfono) no hay desplazamiento horizontal ni elementos encimados en ninguna vista de CA-25.1, y la página principal no se desplaza | HU-25 | Prueba E2E |
| RNF-38 | Ningún contenido queda inalcanzable: con la letra en su tamaño máximo, "baja" y "sube" llegan a todo el escenario | HU-26 | Prueba E2E |

## 5. Fuera de alcance

- Las pantallas de cuenta y de métricas son para el acompañante, que usa teclado para iniciar sesión;
  pueden desplazarse.
- *(v1.2)* Los teléfonos se cubren con CA-25.10 y RNF-43 en posición vertical; la posición horizontal de un
  teléfono no se optimiza.
