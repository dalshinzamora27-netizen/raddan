# Spec 006: Calidad, carga y escalabilidad

| Campo | Valor |
|---|---|
| Estado | Borrador |
| Versión | 1.0 |
| Fecha | 2026-12-07 |
| Depende de | `specs/constitucion.md` y los RNF de las specs 001 a 004 |

## 1. Objetivo

Demostrar con pruebas automáticas que Raddan **funciona de punta a punta**, que **cumple sus metas de
rendimiento** y que **escala horizontalmente** agregando réplicas, sin cambiar código.

## 2. Usuarios

- **Evaluador / equipo de desarrollo:** necesita evidencia reproducible (pruebas y reportes) de calidad,
  rendimiento y escalabilidad.

## 3. Historias de usuario y criterios de aceptación

### HU-18: Pruebas de punta a punta (E2E)
**Como** evaluador, **quiero** que un navegador real use Raddan "hablando" con voz simulada, **para**
comprobar los flujos completos sin intervención humana.

- **CA-18.1** Las pruebas corren en Chromium con el frontend y el backend reales (gateway, asistente,
  usuarios y base de datos). El reconocimiento y la síntesis de voz se reemplazan por dobles de prueba que
  inyectan frases y registran lo que Raddan dice.
- **CA-18.2** Se cubren: palabra de activación y ayuda (spec 001), comando no entendido (CA-05.1), backend
  caído (RNF-05), búsqueda y elección de videos (spec 002), pregunta a Wikipedia, búsqueda web y modo lectura
  (spec 003), registro de cuenta, favoritos, alto contraste y métricas (spec 004).
- **CA-18.3** Las respuestas de servicios externos (YouTube, Wikipedia, páginas web) se simulan para que las
  pruebas sean deterministas y no gasten cuotas.
- **CA-18.4** Una auditoría automática de accesibilidad (axe) no encuentra infracciones graves ni críticas en
  las pantallas de inicio, principal y cuenta (RNF-04).
- **CA-18.5** Las pruebas E2E corren en el CI en cada push y pull request.

### HU-19: Pruebas de carga
**Como** evaluador, **quiero** pruebas de carga reproducibles, **para** verificar las metas de rendimiento.

- **CA-19.1** Con k6 se verifican, como umbrales que hacen fallar la prueba si no se cumplen:
  - RNF-01 y RNF-02: interpretación con p95 < 300 ms y < 1 % de errores con 200 usuarios simultáneos.
  - RNF-09 y RNF-17: búsquedas y resúmenes con acierto de caché, p95 < 100 ms.
  - RNF-10: tasa de aciertos de caché ≥ 70 % con consultas realistas (varias formas de pedir lo mismo).
  - RNF-19: lectura de favoritos e historial, p95 < 150 ms con 200 usuarios simultáneos.
- **CA-19.2** Las pruebas de carga no consultan servicios externos más de lo necesario para llenar la caché
  (como máximo 20 consultas distintas por prueba).
- **CA-19.3** Cada prueba guarda su resumen en `docs/resultados/` y los resultados se explican en
  `docs/resultados/README.md`.

### HU-20: Escalado horizontal
**Como** evaluador, **quiero** ver que agregar réplicas aumenta la capacidad, **para** comprobar que la
arquitectura escala (constitución, principio 5; RNF-03).

- **CA-20.1** Un **balanceador de carga** (nginx) es el único punto de entrada público y reparte las
  peticiones entre las réplicas del gateway. El gateway ya no publica un puerto propio.
- **CA-20.2** El gateway, el asistente y el servicio de medios se pueden escalar con
  `docker compose up -d --scale <servicio>=N` sin cambiar código ni configuración.
- **CA-20.3** El balanceador reemplaza la cabecera `X-Forwarded-For` con la IP real del cliente (nunca la
  que envía el cliente), para que el límite por IP del gateway siga funcionando detrás de él.
- **CA-20.4** Una prueba de estrés compara la misma carga con 1 y con 3 réplicas, y otra compara respuestas
  con caché y sin caché. Los resultados se documentan (CA-19.3).

## 4. Requerimientos funcionales

| ID | Requerimiento | Historias |
|---|---|---|
| RF-23 | Suite E2E con Playwright y dobles de la Web Speech API | HU-18 |
| RF-24 | Job de E2E en el CI que levanta el stack con Docker Compose | HU-18 |
| RF-25 | Scripts k6 con umbrales para cada RNF de rendimiento | HU-19 |
| RF-26 | Balanceador nginx delante del gateway, con descubrimiento de réplicas por DNS de Docker | HU-20 |
| RF-27 | Configuración de prueba de carga que eleva el límite de peticiones, sin tocar la de producción | HU-19 |

## 5. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-21 | Mantenibilidad | Las pruebas E2E terminan en menos de 3 minutos en el CI | Duración del job |
| RNF-22 | Escalabilidad | Con 3 réplicas, el throughput máximo sostenido es mayor que con 1 | Prueba de estrés documentada |
| RNF-23 | Seguridad | El balanceador no expone los servicios internos ni acepta `X-Forwarded-For` del cliente | Revisión de configuración y prueba |

## 6. Fuera de alcance

- Autoescalado automático (requiere un orquestador como Kubernetes): se documenta como trabajo futuro.
- Pruebas de carga contra el despliegue en internet (se harán solo si el proveedor lo permite).
