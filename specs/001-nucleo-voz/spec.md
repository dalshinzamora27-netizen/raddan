# Spec 001: Núcleo de voz de Raddan

| Campo | Valor |
|---|---|
| Estado | Borrador |
| Versión | 1.1 |
| Fecha | 2026-12-15 |
| Depende de | `specs/constitucion.md` |

## 1. Problema

En el mundo, 1 300 millones de personas viven con una discapacidad importante (OMS, 2022), y en los
países de ingresos bajos y medianos el acceso a tecnologías de apoyo cubre apenas el 3 % de la
necesidad (OMS y UNICEF, 2022). En el Perú, 485 211 personas tienen dificultad para moverse o usar
brazos y piernas (INEI, 2019). En Ayacucho hay 67 082 personas con alguna discapacidad, y el 27 % de
ellas presenta dificultades de movilidad (Congreso de la República, 2024).

Estas personas no pueden usar teclado ni ratón y dependen de terceros para tareas digitales básicas:
buscar información, ver contenido o comunicarse. **La interfaz tradicional es la barrera.**

Raddan elimina esa barrera para la navegación web: todo se hace con la voz y Raddan responde con voz.

## 2. Usuarios

| Perfil | Descripción | Necesidad principal |
|---|---|---|
| **Usuario principal** | Persona con discapacidad física que no puede usar teclado ni ratón y conserva el habla | Usar la web sin ayuda de terceros |
| **Acompañante** | Familiar o cuidador que hace la configuración inicial | Dejar Raddan listo una sola vez |

**Fuera del alcance:** personas con discapacidad del habla o cognitiva (igual que en la delimitación del estudio).

## 3. Alcance de esta spec

Esta spec define **solo el núcleo**: escuchar, entender, responder y ejecutar comandos del sistema.
Las funciones concretas van en specs propias:

- 002: YouTube (buscar, reproducir y controlar videos)
- 003: Búsqueda web con lectura en voz alta
- 004: Usuarios, favoritos e historial
- 005: Mensajes por WhatsApp

## 4. Historias de usuario y criterios de aceptación

### HU-01: Activar Raddan sin manos
**Como** usuario principal, **quiero** que Raddan empiece a escucharme apenas abra la página,
**para** no depender de nadie para hacer clic.

- **CA-01.1** Dado que el acompañante ya dio permiso al micrófono una vez, cuando el usuario abre la
  página, Raddan empieza a escuchar automáticamente y dice "Hola, soy Raddan. ¿Qué quieres hacer?".
- **CA-01.2** Dado que el micrófono no tiene permiso, cuando se abre la página, se muestra una pantalla
  de configuración inicial con un solo botón grande "Comenzar", pensada para el acompañante.
- **CA-01.3** Dado que el navegador no soporta reconocimiento de voz, se muestra un aviso que recomienda
  usar Chrome o Edge.

### HU-02: Palabra de activación
**Como** usuario principal, **quiero** que Raddan solo actúe cuando digo su nombre,
**para** que no ejecute cosas cuando hablo con otras personas.

- **CA-02.1** Cuando el usuario dice "Raddan" seguido de un comando (por ejemplo "Raddan, ayuda"), el
  comando se ejecuta.
- **CA-02.2** Cuando el usuario habla sin decir "Raddan", no se ejecuta nada.
- **CA-02.3** Cuando el usuario dice solo "Raddan", Raddan responde "Te escucho" y ejecuta la siguiente
  frase aunque no lleve la palabra de activación (ventana de 8 segundos).
- **CA-02.4** Cuando Raddan termina de hacer una pregunta ("¿Cuál pongo?", "¿Seguro? Di sí o no"), abre la
  misma ventana de 8 segundos: el usuario responde ("el segundo", "sí") sin repetir "Raddan".

### HU-03: Respuesta por voz y en pantalla
**Como** usuario principal, **quiero** que Raddan me confirme en voz alta lo que entendió y lo que hizo,
**para** saber que funcionó sin tener que mirar con detalle la pantalla.

- **CA-03.1** Cada comando ejecutado tiene una confirmación hablada breve (máximo 2 oraciones).
- **CA-03.2** La pantalla muestra en letra grande lo que Raddan escuchó y lo que respondió.
- **CA-03.3** Mientras Raddan habla, no interpreta su propia voz como un comando.
- **CA-03.4** Un orbe animado muestra el estado de Raddan (escuchando, pensando, hablando, en pausa) con color
  y movimiento distintos, siempre junto al texto del estado (nunca solo con color). Las animaciones se
  desactivan si el sistema pide reducir el movimiento, y el modo alto contraste quita los efectos visuales.
  *(v1.1)* El tema visual es cian sobre un fondo casi negro con trazas de circuito, partículas que
  titilan y estelas de luz; los textos mantienen el contraste AA de RNF-04.

### HU-04: Comandos del sistema
**Como** usuario principal, **quiero** comandos básicos para manejar a Raddan,
**para** tener control total solo con la voz.

| Comando (ejemplos de frases) | Intención | Resultado |
|---|---|---|
| "ayuda", "qué puedes hacer" | `ayuda` | Raddan enumera en voz alta lo que puede hacer |
| "repite", "qué dijiste" | `repetir` | Repite su última respuesta |
| "más despacio", "más rápido" | `velocidad_voz` | Ajusta la velocidad de su voz |
| "silencio", "deja de escuchar" | `pausar_escucha` | Deja de ejecutar comandos hasta que oiga "Raddan, despierta" |
| "Raddan, despierta" | `reanudar_escucha` | Vuelve a escuchar |
| "cancela", "detente" | `cancelar` | Interrumpe lo que está diciendo o haciendo |
| "qué hora es", "dime la hora" | `hora` | Dice la hora actual, por ejemplo "Son las 3 y 25 de la tarde" |
| "qué día es hoy", "qué fecha es" | `fecha` | Dice la fecha actual, por ejemplo "Hoy es lunes 7 de diciembre" |

- **CA-04.1** Cada intención de la tabla se reconoce con al menos 2 frases distintas.
- **CA-04.2** Las frases se reconocen sin importar mayúsculas, tildes ni palabras de cortesía
  ("por favor", "oye").

### HU-05: Comando no entendido
**Como** usuario principal, **quiero** que Raddan me avise cuando no entiende,
**para** poder repetir o decirlo de otra forma.

- **CA-05.1** Si la frase no corresponde a ninguna intención, Raddan responde "No entendí. Puedes decir
  'ayuda' para saber qué puedo hacer".
- **CA-05.2** Tras 3 comandos no entendidos seguidos, Raddan sugiere en voz alta 3 comandos de ejemplo.

## 5. Requerimientos funcionales

| ID | Requerimiento | Historias |
|---|---|---|
| RF-01 | El sistema reconoce voz en español de forma continua en el navegador | HU-01 |
| RF-02 | El sistema detecta la palabra de activación "Raddan" | HU-02 |
| RF-03 | El servicio de asistente convierte una frase en una intención estructurada (`intencion`, `parametros`, `confianza`) | HU-04, HU-05 |
| RF-04 | El sistema responde con voz sintetizada y con texto en pantalla | HU-03 |
| RF-05 | El sistema ejecuta los comandos del sistema de la tabla HU-04 | HU-04 |
| RF-06 | El sistema registra cada comando con su resultado y duración, para medir la accesibilidad (sección 7) | Todas |

## 6. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-01 | Rendimiento | El endpoint de interpretación responde en p95 < 300 ms | Prueba de carga k6 |
| RNF-02 | Escalabilidad | Soporta 200 usuarios simultáneos sin superar 1 % de errores | Prueba de carga k6 |
| RNF-03 | Escalabilidad | El servicio de asistente no guarda estado, así que se puede replicar horizontalmente | Revisión de arquitectura y prueba con 3 réplicas |
| RNF-04 | Accesibilidad | Cumple WCAG 2.1 AA: contraste ≥ 4.5:1, texto mínimo de 20 px, uso completo sin teclado ni ratón | Auditoría con axe y prueba E2E |
| RNF-05 | Disponibilidad | Si el backend no responde, el frontend lo dice por voz en vez de quedarse en silencio | Prueba E2E con backend caído |
| RNF-06 | Seguridad | Rate limiting de 60 comandos por minuto por usuario; HTTPS obligatorio | Prueba de integración |
| RNF-07 | Compatibilidad | Funciona en Chrome y Edge de escritorio, en sus versiones actuales | Prueba E2E |
| RNF-08 | Privacidad | No se guarda audio; solo el texto del comando y su resultado | Revisión de código |

## 7. Métricas de accesibilidad

Alineadas con las dimensiones de la variable "accesibilidad digital" del proyecto de tesis del autor:

| Dimensión | Indicador | Cómo lo mide Raddan | Meta |
|---|---|---|---|
| Tiempo de ejecución | Segundos desde que el usuario termina de hablar hasta que la acción se completa | RF-06 registra la duración de cada comando | Mediana < 2 s |
| Autonomía | % de comandos entendidos y ejecutados al primer intento | RF-06 registra el éxito o fallo | ≥ 85 % |
| Usabilidad percibida | Puntaje de la escala SUS | Cuestionario aplicado a usuarios de prueba | ≥ 68 (sobre el promedio) |

## 8. Limitaciones conocidas

- El reconocimiento de voz del navegador (Web Speech API) procesa el audio en servidores del proveedor
  del navegador. Se informa al usuario en la pantalla de configuración inicial.
- Los navegadores pueden bloquear la voz sintetizada hasta que el usuario interactúe una vez con la
  página (política de reproducción automática). Si ocurre, Raddan muestra un botón a pantalla completa
  "Toca la pantalla una vez para activar la voz", pensado para el acompañante. Para un uso 100 % sin
  manos, el acompañante puede crear un acceso directo de Chrome con la opción
  `--autoplay-policy=no-user-gesture-required`.
- Por seguridad, los navegadores no permiten que una página controle otros sitios web. Raddan actúa
  solo dentro de su propia página (ver "Trabajo futuro" en el informe: extensión de navegador).

## 9. Referencias

- Congreso de la República del Perú. (2024). *Población con discapacidad en el Perú* (Nota de Información Referencial N.° 28/2024-2025-ASISP/DIP).
- Instituto Nacional de Estadística e Informática. (2019). *Perú: Perfil sociodemográfico de la población con discapacidad, 2017*. INEI.
- Organización Mundial de la Salud. (2022). *Global report on health equity for persons with disabilities*. OMS.
- Organización Mundial de la Salud y UNICEF. (2022). *Global report on assistive technology*. OMS y UNICEF.
