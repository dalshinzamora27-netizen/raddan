# Spec 004: Usuarios, favoritos, historial y métricas

| Campo | Valor |
|---|---|
| Estado | Borrador |
| Versión | 1.0 |
| Fecha | 2026-12-07 |
| Depende de | `specs/constitucion.md`, `specs/001-nucleo-voz/spec.md` |

## 1. Objetivo

Que Raddan recuerde a cada usuario: sus preferencias de voz y pantalla, sus favoritos y su historial, y
que mida su uso con las métricas de accesibilidad de la spec 001 (sección 7).

## 2. Decisión de diseño: quién crea la cuenta

Dictar un correo y una contraseña por voz es lento y poco seguro (otras personas lo escuchan). Por eso:

- El **acompañante** crea la cuenta e inicia sesión **una sola vez**, con teclado, en la pantalla de configuración.
- La sesión queda abierta en ese navegador (token de larga duración que se renueva solo).
- Desde ahí, el usuario principal **nunca tiene que escribir nada**.
- Sin cuenta, Raddan funciona igual como **invitado**, pero sin favoritos, historial ni preferencias guardadas.

## 3. Historias de usuario y criterios de aceptación

### HU-13: Configuración inicial (acompañante)
- **CA-13.1** El acompañante puede registrarse con nombre, correo y contraseña (mínimo 8 caracteres).
- **CA-13.2** Después de iniciar sesión, la sesión se mantiene al cerrar y reabrir el navegador durante 30 días.
- **CA-13.3** Si el token expira, Raddan avisa por voz: "Tu sesión terminó. Pide a tu acompañante que vuelva a ingresar".

### HU-14: Preferencias por voz
**Como** usuario principal, **quiero** que Raddan recuerde cómo me gusta, **para** no repetir ajustes cada vez.

- **CA-14.1** "Habla más despacio", "letra más grande", "activa alto contraste", "volumen por defecto en 50"
  cambian la preferencia y se guardan en mi cuenta.
- **CA-14.2** Al volver a entrar, Raddan aplica las preferencias guardadas antes de saludar.

### HU-15: Favoritos
- **CA-15.1** Con un video o página abierta, "guarda en favoritos" lo guarda y Raddan confirma con el título.
- **CA-15.2** "Mis favoritos" muestra la lista numerada y Raddan la lee.
- **CA-15.3** "Pon mi favorito 2" o "abre mi favorito 2" lo abre según su tipo (video o página).
- **CA-15.4** "Borra el favorito 2" pide confirmación ("¿Seguro? Di sí o no") antes de borrar.

### HU-16: Historial
- **CA-16.1** "Qué hice hoy" o "mi historial" lee los últimos 5 comandos ejecutados con éxito.
- **CA-16.2** "Borra mi historial" pide confirmación y luego borra todos los comandos del usuario.

### HU-17: Métricas de accesibilidad (acompañante o investigador)
- **CA-17.1** Una pantalla de métricas muestra, para el usuario y un rango de fechas: número de comandos,
  % de éxito al primer intento, mediana de duración y las intenciones más usadas.
- **CA-17.2** Las métricas se pueden exportar a CSV (para el análisis del estudio de tesis).

### Comandos de voz de esta spec

| Comando (ejemplos) | Intención | Parámetros |
|---|---|---|
| "guarda en favoritos", "agrégalo a favoritos" | `favorito_guardar` | — |
| "mis favoritos", "lee mis favoritos" | `favoritos_listar` | — |
| "pon mi favorito 2", "abre el favorito número dos" | `favorito_abrir` | `indice` |
| "borra el favorito 2" | `favorito_borrar` | `indice` |
| "qué hice hoy", "mi historial" | `historial_leer` | — |
| "borra mi historial" | `historial_borrar` | — |
| "letra más grande", "letra más pequeña" | `preferencia_texto` | `direccion`: `subir` \| `bajar` |
| "activa el alto contraste", "desactiva el alto contraste" | `preferencia_contraste` | `activar`: `si` \| `no` |
| "volumen por defecto en 50" | `preferencia_volumen` | `valor` |
| "sí", "claro" / "no", "mejor no" | `confirmar_si` / `confirmar_no` | — |

- **CA-14.3** "Más despacio" y "más rápido" (spec 001) también se guardan en la cuenta.
- **CA-15.5** Sin sesión iniciada, los comandos de esta spec responden: "Para guardar favoritos e historial,
  tu acompañante debe iniciar sesión en la configuración".
- **CA-15.6** Una confirmación pendiente se cancela si no hay respuesta en 8 segundos o si el usuario dice
  "cancela".

## 4. Requerimientos funcionales

| ID | Requerimiento | Historias |
|---|---|---|
| RF-17 | Registro e inicio de sesión con contraseña cifrada (bcrypt/argon2) y JWT de acceso (15 min) + token de renovación (30 días) | HU-13 |
| RF-18 | CRUD de preferencias del usuario | HU-14 |
| RF-19 | CRUD de favoritos (tipos: `video`, `pagina`, `contacto`) | HU-15 |
| RF-20 | Registro asíncrono de cada comando (texto, intención, éxito, duración) y borrado del historial | HU-16 |
| RF-21 | Endpoint de métricas agregadas por rango de fechas y exportación CSV | HU-17 |
| RF-22 | Las acciones destructivas por voz piden confirmación ("sí" / "no") | HU-15, HU-16 |

## 5. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-19 | Rendimiento | Lectura de favoritos e historial: p95 < 150 ms con 200 usuarios simultáneos | k6 |
| RNF-20 | Escalabilidad BD | Lecturas de historial y favoritos van a la réplica de lectura; escrituras al primario | Prueba de integración + revisión |
| RNF-21 | Escalabilidad BD | La tabla de comandos está particionada por mes e indexada por `(usuario_id, creado_en)` | Migración + `EXPLAIN` en el informe |
| RNF-22 | Seguridad | Un usuario solo puede leer y cambiar sus propios datos | Pruebas de integración de autorización |
| RNF-23 | Seguridad | Rate limiting en login: 5 intentos fallidos por 15 minutos por IP | Prueba de integración |
| RNF-24 | Privacidad | El usuario puede borrar su cuenta y todos sus datos | Prueba de integración |
