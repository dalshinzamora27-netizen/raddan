# Plan técnico: Spec 006, Calidad, carga y escalabilidad

## 1. Pruebas E2E (HU-18)

- **Dónde:** `frontend/e2e/`, con Playwright y `@axe-core/playwright`. Los archivos terminan en `.e2e.ts` para que
  Vitest no los confunda con pruebas unitarias.
- **Voz simulada:** un script que se inyecta antes de cargar la página (`addInitScript`) reemplaza:
  - `SpeechRecognition`: la prueba llama a `oir("Raddan, ayuda")` y el doble emite un resultado final con
    índices crecientes, igual que Chrome en modo continuo.
  - `speechSynthesis`: registra cada texto que Raddan dice y termina enseguida. La prueba espera a que Raddan
    calle más de 400 ms antes de hablar (respeta el guardia de eco, CA-03.3).
- **Backend real:** gateway, asistente, usuarios, PostgreSQL y Redis en Docker. Las llamadas a medios
  (`/api/media/**`) y a YouTube se interceptan con `page.route` y devuelven datos fijos (CA-18.3).
- **CI:** job `e2e` que crea un `.env` con valores aleatorios, levanta el stack, espera a `/health/all`,
  instala Chromium y corre la suite. Sube el reporte HTML como artefacto si algo falla.

## 2. Balanceador y escalado (HU-20)

```
Navegador ──► nginx (edge, :8000) ──► gateway × N ──► assistant × N
                                                   ├─► media × N
                                                   └─► users ──► PostgreSQL primario / réplica
```

- `infra/nginx/nginx.conf`: `upstream` con `server gateway:8000 resolve` y `resolver 127.0.0.11` (DNS de
  Docker). nginx vuelve a resolver el nombre cada 5 s, así que descubre las réplicas nuevas sin reiniciarse, y
  reparte por round robin. Conexiones keepalive hacia el gateway.
- `proxy_set_header X-Forwarded-For $remote_addr`: **reemplaza** la cabecera (no la extiende), así que un cliente
  no puede falsificar su IP. El gateway pasa a confiar en ella (`TRUST_PROXY_HEADERS=true`) porque solo nginx
  puede llegar a él.
- Del gateway a los servicios: httpx abre varias conexiones bajo carga y cada conexión nueva resuelve el nombre
  por DNS de Docker, que rota las IP de las réplicas; así la carga también se reparte entre asistentes y medios.
  Se verifica contando las peticiones de cada réplica en sus logs.
- Todos los servicios replicables ya no guardan estado en memoria (constitución, principio 5): sesiones en JWT,
  límites y caché en Redis.

## 3. Pruebas de carga (HU-19)

- **Herramienta:** k6, scripts en `load/`. Se apuntan a `BASE_URL` (por defecto `http://localhost:8000`).
- **Configuración de carga:** `docker-compose.loadtest.yml` sube `RATE_LIMIT_PER_MINUTE`. Con 200 usuarios
  virtuales saliendo de una sola PC, el límite por IP de producción (correcto para usuarios reales) cortaría la
  prueba; el limitador ya está cubierto por las pruebas del gateway.
- **Usuarios:** `setup()` registra 50 cuentas de prueba (correos `carga-…@example.com`) y les crea favoritos. Cada
  usuario virtual usa una de ellas.

| Script | Qué simula | Umbrales |
|---|---|---|
| `comandos.js` | 200 usuarios dando comandos de voz: interpretar + registrar el comando, con pausas de 1 a 3 s | RNF-01 p95 < 300 ms; RNF-02 errores < 1 % |
| `cache.js` | Calienta la caché con 10 temas de YouTube y 10 preguntas de Wikipedia (≤ 20 consultas externas), y después 200 usuarios piden esos temas con distintas frases | RNF-09 / RNF-17 p95 < 100 ms en aciertos; RNF-10 aciertos ≥ 70 % |
| `favoritos.js` | 200 usuarios leyendo favoritos e historial (van a la réplica de lectura) | RNF-19 p95 < 150 ms |
| `estres.js` | Tasa de llegada creciente sobre `/interpret` hasta saturar | Se registra el throughput máximo y el p95 (RNF-22) |

- `cache.js` también mide la diferencia con caché y sin caché: etiqueta las primeras consultas (MISS) y las
  siguientes (HIT) y reporta el p95 de cada grupo (CA-20.4).
- `handleSummary` guarda un JSON por prueba en `docs/resultados/`.

## 4. Demostración de escalado (CA-20.4)

1. `docker compose -f docker-compose.yml -f docker-compose.loadtest.yml up -d` con 1 réplica de cada servicio.
2. `k6 run load/estres.js` → anotar el throughput máximo.
3. `docker compose ... up -d --scale gateway=3 --scale assistant=3`.
4. Repetir `estres.js` y comparar. Resultados y conclusión en `docs/resultados/README.md`.
