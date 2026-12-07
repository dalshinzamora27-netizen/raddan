# Tareas: Spec 004, Usuarios, favoritos, historial y métricas

## Servicio de usuarios
- [x] T-01 Estructura del servicio, configuración y conexiones primario/réplica
- [x] T-02 Migración inicial con Alembic (tablas, índices, particiones de `comandos`)
- [x] T-03 Registro, login, renovación y logout (RF-17, RNF-23)
- [x] T-04 Perfil y borrado de cuenta (RNF-24)
- [x] T-05 Preferencias (RF-18)
- [x] T-06 Favoritos (RF-19)
- [x] T-07 Registro e historial de comandos (RF-20)
- [x] T-08 Métricas y exportación CSV (RF-21)
- [x] T-09 Pruebas de integración con PostgreSQL real, incluidas las de autorización (RNF-22)

## API Gateway
- [x] T-10 Enrutamiento a los servicios internos
- [x] T-11 Validación de JWT y cabecera `X-User-Id`
- [x] T-12 Rate limiting por usuario o IP (RNF-06)
- [x] T-13 Pruebas

## Infraestructura
- [x] T-14 Réplica de lectura de PostgreSQL en docker-compose (RNF-20)
- [x] T-15 Gateway y servicio de usuarios en docker-compose y en el CI

## Frontend
- [x] T-16 Pantalla de registro e inicio de sesión del acompañante, y renovación automática (HU-13)
- [x] T-17 El frontend llama a todo a través del gateway
- [x] T-18 Comandos de voz: preferencias, favoritos e historial con confirmación (HU-14 a HU-16, RF-22)
- [x] T-19 Registro de cada comando con su duración (RF-20)
- [x] T-20 Pantalla de métricas con exportación CSV (HU-17)
