# Tareas: Spec 006, Calidad, carga y escalabilidad

## Escalado
- [x] T-01 Balanceador nginx delante del gateway, con descubrimiento de réplicas (RF-26, CA-20.1 a CA-20.3)
- [x] T-02 `docker-compose.loadtest.yml` con el límite de peticiones elevado (RF-27)

## E2E
- [x] T-03 Playwright, dobles de la Web Speech API y ayudas de prueba (RF-23)
- [x] T-04 Escenarios E2E de las specs 001 a 004 y auditoría axe (CA-18.2, CA-18.4)
- [x] T-05 Job de E2E en el CI (RF-24, CA-18.5)

## Carga
- [x] T-06 Scripts k6 con umbrales: comandos, caché, favoritos y estrés (RF-25)
- [x] T-07 Ejecutar las pruebas, comparar 1 y 3 réplicas, con y sin caché, y documentar (CA-19.3, CA-20.4)
