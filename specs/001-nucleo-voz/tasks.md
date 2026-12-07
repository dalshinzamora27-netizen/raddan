# Tareas: Spec 001, Núcleo de voz

## Infraestructura
- [x] T-01 `docker-compose.yml` con PostgreSQL, Redis y el servicio de asistente, con healthchecks
- [x] T-02 `.env.example`, `.gitignore`, `.gitattributes`
- [x] T-03 Workflow de CI que corre las pruebas del servicio de asistente

## Servicio de asistente (backend)
- [x] T-04 Estructura del servicio (FastAPI, `/health`, Dockerfile con usuario sin privilegios)
- [x] T-05 Normalizador de texto (CA-04.2)
- [x] T-06 Interfaz `IntentParser` y `RuleParser` con las intenciones de HU-04 (CA-04.1)
- [x] T-07 Intención `desconocido` (CA-05.1)
- [x] T-08 Endpoint `POST /interpret` con validación (RF-03)
- [x] T-09 Pruebas unitarias y de integración

## Frontend
- [x] T-10 Módulo de reconocimiento continuo de voz (RF-01, CA-01.1, CA-01.3)
- [x] T-11 Detección de la palabra "Raddan" y ventana de 8 s (RF-02, HU-02)
- [x] T-12 Síntesis de voz y no escucharse a sí mismo (RF-04, CA-03.1, CA-03.3)
- [x] T-13 Pantalla de configuración inicial para el acompañante (CA-01.2)
- [x] T-14 Ejecutores de comandos del sistema (RF-05)
- [x] T-15 Contador de 3 comandos no entendidos (CA-05.2)
- [ ] T-16 Pruebas E2E con Playwright

## Comandos de hora y fecha (HU-04)
- [x] T-17 Reglas `hora` y `fecha` en el asistente, con pruebas (CA-04.1)
- [x] T-18 Ejecutores `hora` y `fecha` en el frontend con el reloj del navegador, y ayuda actualizada, con pruebas
