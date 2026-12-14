# Raddan

Asistente web controlado **solo con la voz**, pensado para personas que no pueden usar teclado ni ratón.
Basta decir **“Raddan”** y luego el pedido: buscar y controlar videos de YouTube, guardar favoritos,
consultar el historial o cambiar el tamaño de la letra, sin tocar nada.

Proyecto del curso **Arquitectura de Software** (UNSCH) y prototipo de la tesis sobre control por voz
para personas con discapacidad física en Huamanga.

**Pruébalo:** https://raddan.pages.dev (en Chrome o Edge; el backend responde mientras la computadora del
autor esté encendida, ver [Despliegue](#despliegue)).

## Desarrollo guiado por especificaciones (SDD)

Las especificaciones en [`specs/`](specs/) son la fuente de verdad. El código se deriva de ellas:

1. Se edita una spec (por ejemplo `specs/002-youtube/spec.md`) y se sube a `main`.
2. El workflow [**SDD automático**](.github/workflows/sdd.yml) detecta el cambio, y Claude lo implementa
   siguiendo [`CLAUDE.md`](CLAUDE.md): actualiza plan y tareas, cambia el código, escribe las pruebas y las corre.
3. Se abre un **pull request** con el cambio; el CI lo valida y una persona lo revisa antes de aceptarlo.
4. Cada cambio queda registrado en [`specs/historial.md`](specs/historial.md).

| Spec | Contenido | Estado |
|---|---|---|
| [`constitucion.md`](specs/constitucion.md) | Principios, stack y convenciones | Vigente |
| [001 Núcleo de voz](specs/001-nucleo-voz/spec.md) | Palabra de activación, reconocimiento, voz y comandos del sistema | Implementada |
| [002 YouTube](specs/002-youtube/spec.md) | Búsqueda y control del reproductor por voz | Implementada |
| [003 Búsqueda web](specs/003-busqueda-web/spec.md) | Wikipedia, búsqueda web y modo lectura | Implementada |
| [004 Usuarios](specs/004-usuarios/spec.md) | Cuentas, favoritos, historial, preferencias y métricas | Implementada |
| [005 WhatsApp](specs/005-whatsapp/spec.md) | Mensajes con enlaces wa.me | Pendiente |
| [006 Calidad y escalabilidad](specs/006-calidad-y-escalabilidad/spec.md) | E2E, pruebas de carga, balanceador y escalado horizontal | Implementada |
| [007 Intérprete con IA](specs/007-interprete-ia/spec.md) | Claude para frases que las reglas no entienden, con circuit breaker | Implementada |

Si un commit trae a la vez el cambio de spec y su implementación hecha a mano, su mensaje lleva `[skip sdd]`
para que el workflow no la implemente dos veces.

## Arquitectura

Microservicios detrás de un API Gateway. Detalle, diagramas C4 y decisiones (ADR) en
[`docs/arquitectura.md`](docs/arquitectura.md).

```
Navegador (React + Web Speech API)
        │
   nginx        ── balanceador: único punto de entrada, reparte entre réplicas
        │
   API Gateway × N ── JWT, rate limiting, enrutamiento
   ├── assistant   interpreta el texto: reglas primero, Claude si no entienden (circuit breaker)
   ├── media       búsqueda en YouTube con caché en Redis y cuota diaria
   └── users       cuentas, favoritos, historial y métricas
                     ├── PostgreSQL primario (escrituras)
                     └── PostgreSQL réplica (lecturas)
```

| Capa | Tecnología |
|---|---|
| Frontend | React 19, TypeScript, Vite, Vitest |
| Backend | Python 3.11, FastAPI |
| Datos | PostgreSQL 16 con réplica de lectura y tabla particionada, Redis 7 |
| Infraestructura | Docker Compose, GitHub Actions |

## Ejecutar en local

Requisitos: Docker Desktop, Node 24 y Google Chrome o Microsoft Edge.

```bash
cp .env.example .env        # completar las claves (YouTube Data API, contraseñas, JWT)
docker compose up -d --build
cd frontend && npm ci && npm run dev
```

Abrir http://localhost:5173. El backend queda en http://localhost:8000 (`/health/all` muestra el estado
de cada servicio).

## Despliegue

Spec 009. Sin servidor alquilado y con planes gratuitos:

```
Navegador ──HTTPS──▶ Cloudflare Pages (CDN): frontend estático
                         └─ /api/*  función de Pages ──▶ Cloudflare Tunnel ──▶ edge (nginx) en Docker
```

- El frontend se sirve desde la CDN de Cloudflare en https://raddan.pages.dev.
- Una función de Pages (`frontend/functions/`) reenvía `/api/*` al túnel: el navegador solo habla con
  `raddan.pages.dev`, así que no hace falta CORS ni escribir la dirección del túnel en el código.
- El servicio `tunnel` de Docker Compose (perfil `publico`) abre una conexión **saliente** hacia Cloudflare:
  no se abren puertos en el router.

Publicar (Docker Desktop abierto y `npx wrangler login` hecho una vez):

```powershell
powershell -ExecutionPolicy Bypass -File deploy\publicar.ps1
```

El script levanta el stack con el túnel, espera su dirección, la guarda como secreto `BACKEND_URL` de Pages
y publica el frontend. Cada push a `main` con las pruebas en verde también publica el frontend desde
GitHub Actions, si el repositorio tiene los secretos `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.

Limitaciones: el subdominio es `*.pages.dev` (sin dominio propio) y la dirección del túnel rápido cambia al
reiniciarlo, por eso se vuelve a ejecutar el script después de encender la computadora.

## Pruebas

```bash
cd services/<servicio> && pytest     # assistant, media, users (PostgreSQL real), gateway
cd frontend && npm test
```

```bash
cd frontend && npm run e2e           # E2E: navegador real con voz simulada contra el stack en Docker
k6 run load/comandos.js              # carga: ver docs/resultados/README.md para todas las pruebas
docker compose up -d --scale gateway=3 --scale assistant=3   # escalar sin cambiar código
```

El [CI](.github/workflows/ci.yml) corre lint, pruebas, build y E2E en cada push y pull request.
Resultados medidos de carga y escalado: [`docs/resultados/README.md`](docs/resultados/README.md).
