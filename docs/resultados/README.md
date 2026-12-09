# Resultados de calidad, carga y escalabilidad (spec 006)

Medido el 7 de diciembre de 2026 en una PC de desarrollo: 16 núcleos lógicos y 8 GB de memoria para Docker,
con Windows 11 y Docker Desktop. k6 y todos los contenedores corren en la misma máquina, así que los números
son conservadores: en producción el generador de carga y el sistema no compiten por la CPU.

Los JSON de esta carpeta son los resúmenes completos que guarda cada prueba (`handleSummary`).

## Pruebas E2E (HU-18)

16 pruebas con Playwright en Chromium contra el stack real, con la voz simulada. Duran unos 15 s, lejos del
límite de 3 minutos de RNF-28.

| Archivo | Qué cubre |
|---|---|
| `frontend/e2e/core.e2e.ts` | Saludo, palabra "Raddan", ayuda, hora, frases ignoradas, no entendido, "repite", backend caído |
| `frontend/e2e/media.e2e.ts` | Búsqueda y elección de videos; Wikipedia; respaldo con búsqueda web; modo lectura; página ilegible |
| `frontend/e2e/account.e2e.ts` | Registro, favoritos por voz, alto contraste, registro de comandos y pantalla de métricas |
| `frontend/e2e/accessibility.e2e.ts` | Auditoría axe (WCAG 2.1 AA) de inicio, pantalla principal, modo lectura y cuenta, también en alto contraste |

**Resultado: 16 de 16 pasan; axe no encuentra infracciones graves ni críticas.**

Las pruebas E2E encontraron dos errores reales que las pruebas unitarias no veían, y se corrigieron:

1. Al leer en voz alta, los textos se cortaban en cualquier punto ("buses.example" se leía "buses. example").
2. Si una página no se podía leer, Raddan se quedaba "Pensando…" para siempre: un `return promesa` sin `await`
   dentro de un `try` dejaba escapar el error.

## Pruebas de carga (HU-19)

Configuración: `docker compose -f docker-compose.yml -f docker-compose.loadtest.yml up -d`, 1 réplica de cada
servicio salvo que se indique otra cosa.

| Requisito | Prueba | Meta | Resultado | |
|---|---|---|---|---|
| RNF-01 | `comandos.js`, 200 usuarios | Interpretar: p95 < 300 ms | **p95 = 9,7 ms** | ✓ |
| RNF-02 | `comandos.js`, 200 usuarios | Errores < 1 % | **0 %** de 16 616 peticiones | ✓ |
| RNF-19 | `favoritos.js`, 200 usuarios | Favoritos e historial: p95 < 150 ms | **10,7 ms** y **11,9 ms** | ✓ |
| RNF-09 | `cache.js`, 200 usuarios | YouTube con caché: p95 < 100 ms | **p95 = 19 ms** | ✓ |
| RNF-17 | `cache.js`, 200 usuarios | Wikipedia con caché: p95 < 100 ms | **p95 = 17 ms** | ✓ |
| RNF-10 | `cache.js`, 200 usuarios | Aciertos de caché ≥ 70 % | **100 %** (99,75 % contando el calentamiento) | ✓ |

La prueba de favoritos lee de la **réplica de lectura** de PostgreSQL (RNF-20).

### Con caché y sin caché (CA-20.4)

Datos de `cache-frio.json`: la caché empezó vacía, se hicieron 18 consultas reales a YouTube y Wikipedia y
después unas 7 300 consultas que ya estaban en caché.

| Misma ejecución (`cache-frio.json`) | p50 | p95 |
|---|---|---|
| Sin caché (YouTube / Wikipedia) | 328 ms | 522 ms |
| Con caché (Redis) | 9 ms | 140 ms |

Con caché, la mediana es unas **38 veces menor** y no gasta cuota de la API de YouTube: 7 300 búsquedas
costaron 10 llamadas reales (≈ 1 000 de las 10 000 unidades diarias, en lugar de 730 000).

El p95 con caché de esta ejecución (140 ms) incluye los primeros segundos, cuando el sistema todavía atendía
las consultas reales a las API. Con la caché ya llena (`cache.json`, la prueba de la tabla anterior), la
mediana es de 6 ms y el p95 de 18 ms. Las dos filas de la tabla salen de la misma ejecución para que la
comparación sea justa.

## Escalado horizontal (HU-20)

**Reparto de carga:** con `--scale gateway=3 --scale assistant=3`, 300 peticiones se repartieron así:
gateway 100 / 100 / 100 (round robin de nginx) y asistente 43 / 76 / 61 (DNS de Docker).

**El límite de peticiones sigue siendo exacto con réplicas:** con el límite de producción (180 por minuto e IP),
de esas 300 peticiones pasaron exactamente 180 entre las 3 réplicas, porque el contador vive en Redis (ADR-09).

**Prueba de estrés (`estres.js`):** misma carga creciente, de 50 a 1 200 peticiones por segundo en 2 minutos.

| | 1 réplica | 3 réplicas |
|---|---|---|
| Peticiones respondidas (con éxito o con error) | 46 570 | 54 583 (+17 %) |
| Peticiones exitosas | 14 922 | **54 285** (3,6 veces más) |
| No enviadas por saturación | 25 951 | 17 927 (−31 %) |
| Latencia mediana | 1 003 ms | **10 ms** |
| p95 | 15 001 ms | 6 140 ms |
| Errores | 67,96 % | **0,55 %** |

**Conclusión:** sin cambiar una línea de código, pasar de 1 a 3 réplicas multiplicó por 3,6 las peticiones
exitosas, bajó los errores de 68 % a 0,55 % y la
latencia mediana de 1 s a 10 ms con la misma carga (RNF-29). El cuello de botella con una réplica es el gateway
(un proceso de Python usa un solo núcleo). Con 3 réplicas tampoco se alcanzan los 1 200 por segundo del pico:
ahí el límite pasa a ser la propia PC, que corre a la vez k6, Docker Desktop y los 9 contenedores.

### Hallazgo al reducir réplicas

Al bajar de 3 a 1 réplica, durante unos segundos el DNS de Docker siguió devolviendo las IP de los contenedores
eliminados, y nginx esperaba 3 s por cada uno. Se corrigió en `infra/nginx/nginx.conf`: conexión de 1 s, réplica
que falla queda fuera 10 s (`max_fails`) y hasta 3 intentos en otras réplicas. Las peticiones que ya llegaron a
una réplica nunca se reenvían.

## Intérprete con IA contra la API real (spec 007, T-10)

Medido el 9 de diciembre de 2026 con `services/assistant/scripts/evaluar_ia.py`: 40 frases dichas de otra
forma. Las reglas entienden 16 y las otras 24 van a la IA, como en producción. Detalle en `ia-haiku.json` e
`ia-opus.json`.

| Modelo | Aciertos de la IA | Mediana | p95 | Máximo | Costo por frase |
|---|---|---|---|---|---|
| Haiku 5.5 | 24 de 24 | 830 ms | 1 553 ms | 1 712 ms | 0,00024 USD |
| Opus 5.5 | 24 de 24 | 1 866 ms | 3 447 ms | 3 558 ms | 0,0094 USD |

- Ninguna frase superó el límite de 4 s (RNF-32), aunque Opus quedó cerca. Por eso el modelo por defecto es
  Haiku 5.5: acierta igual, responde en menos de la mitad del tiempo y cuesta unas 40 veces menos.
- **Autonomía:** con la IA, el sistema entiende al primer intento 37 de 40 frases (92,5 %, meta ≥ 85 %);
  solo con reglas, 18 de 40 (45 %).
- La IA rechazó correctamente borrar favoritos, confirmar acciones, la conversación y pedir WhatsApp.
- **Hallazgo:** las 3 frases fallidas las interpretaron mal las reglas con confianza total (por ejemplo,
  "enséñame otras opciones de páginas" se tomó como búsqueda de videos), así que la IA no se consultó.
- **Caché:** la misma frase repetida respondió en 2 ms en lugar de 2,5 s (CA-21.5).

## Cómo repetir las pruebas

```bash
docker compose -f docker-compose.yml -f docker-compose.loadtest.yml up -d
k6 run load/comandos.js
k6 run load/favoritos.js
k6 run load/cache.js
k6 run -e REPLICAS=1 load/estres.js
docker compose -f docker-compose.yml -f docker-compose.loadtest.yml up -d --scale gateway=3 --scale assistant=3
k6 run -e REPLICAS=3 load/estres.js
cd frontend && npm run e2e
```
