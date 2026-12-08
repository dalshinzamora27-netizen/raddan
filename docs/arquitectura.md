# Arquitectura de Raddan

> Derivada de `specs/constitucion.md` y de las specs funcionales. Los diagramas usan Mermaid
> (GitHub los dibuja automáticamente) y siguen el modelo C4: contexto → contenedores → componentes.

---

# Parte I: Arquitectura de alto nivel

## 1. Contexto del sistema (C4, nivel 1)

```mermaid
flowchart LR
    U["👤 Usuario principal<br/>(sin uso de teclado ni ratón)"]
    A["👤 Acompañante<br/>(configuración inicial)"]
    R["🟣 Raddan<br/>Asistente web por voz"]
    YT["YouTube Data API v3"]
    WS["API de búsqueda web"]
    WA["WhatsApp<br/>(enlaces wa.me)"]
    NAV["Navegador<br/>Web Speech API"]

    U -- "habla y escucha" --> R
    A -- "da permiso al micrófono" --> R
    R -- "reconoce y sintetiza voz" --> NAV
    R -- "busca videos" --> YT
    R -- "busca información" --> WS
    R -- "abre chat con mensaje" --> WA
```

## 2. Contenedores (C4, nivel 2)

```mermaid
flowchart TB
    subgraph Cliente["Navegador del usuario"]
        FE["Frontend React + TS<br/>voz, reproductor, UI accesible"]
    end

    CF["Cloudflare<br/>DNS · CDN · HTTPS · WAF"]

    subgraph Backend["Backend (contenedores Docker, sin estado)"]
        LB["Balanceador nginx<br/>único punto de entrada · round robin"]
        GW["API Gateway × N<br/>FastAPI · JWT · rate limiting"]
        US["Servicio de usuarios<br/>FastAPI"]
        AS["Servicio de asistente<br/>FastAPI · intérprete de intenciones"]
        MS["Servicio de medios<br/>FastAPI · YouTube y búsqueda web"]
    end

    subgraph Datos["Capa de datos"]
        PGP[("PostgreSQL primario<br/>escrituras")]
        PGR[("PostgreSQL réplica<br/>lecturas")]
        RD[("Redis<br/>caché · rate limiting")]
    end

    FE -- "HTTPS" --> CF
    CF -- "estáticos desde caché de borde" --> FE
    CF -- "/api/*" --> LB
    LB -- "reparte entre réplicas" --> GW
    GW --> US
    GW --> AS
    GW --> MS
    GW -- "contadores de rate limit" --> RD
    US -- "escribe" --> PGP
    US -- "lee historial y favoritos" --> PGR
    PGP -. "replicación" .-> PGR
    MS -- "caché de búsquedas" --> RD
    MS --> YTAPI["YouTube API"]
    MS --> WSAPI["API de búsqueda web"]
```

| Contenedor | Responsabilidad | ¿Cómo escala? |
|---|---|---|
| Frontend | Voz (reconocimiento y síntesis), reproductor de YouTube, interfaz accesible | Archivos estáticos en la CDN: escala sin servidores propios |
| API Gateway | Punto de entrada único, autenticación JWT, rate limiting, enrutamiento | Horizontal: N réplicas detrás del balanceador |
| Servicio de usuarios | Cuentas, preferencias, favoritos, historial de comandos | Horizontal + réplica de lectura en la base de datos |
| Servicio de asistente | Frase → intención estructurada | Horizontal; es CPU puro y no usa base de datos |
| Servicio de medios | Búsquedas externas con caché | Horizontal; la caché compartida en Redis evita repetir llamadas |

## 3. Despliegue

```mermaid
flowchart LR
    DEV["💻 Desarrollador<br/>edita specs"] -- "git push" --> GH["GitHub<br/>repositorio"]
    GH --> GA["GitHub Actions<br/>lint · pruebas · build · imágenes Docker"]
    GA -- "frontend" --> CFP["Cloudflare Pages"]
    GA -- "imágenes" --> HOST["Hosting de contenedores<br/>(Render)"]
    HOST --> DB[("PostgreSQL gestionado")]
    HOST --> RC[("Redis gestionado")]
    USR["👤 Usuario"] -- "raddan.dominio" --> CF["Cloudflare DNS + CDN"]
    CF --> CFP
    CF -- "api.raddan.dominio" --> HOST
```

**Entornos:**

| Entorno | Para qué | Dónde |
|---|---|---|
| Local | Desarrollo y **pruebas de escalado controladas** (`docker compose --scale` + balanceador Nginx) | PC del desarrollador |
| Producción | Demo pública con dominio propio | Cloudflare + hosting en la nube |

> Las pruebas de carga comparativas (1 réplica vs 3, con caché vs sin caché) se hacen en local, donde
> se controla el número de réplicas sin costo. También se ejecuta una prueba de carga contra producción.

## 4. Decisiones de arquitectura (ADR)

| # | Decisión | Alternativa descartada | Motivo |
|---|---|---|---|
| ADR-01 | Servicios separados detrás de un gateway | Monolito (proyecto del ciclo anterior) | Escalar cada parte por separado y aislar fallos de APIs externas |
| ADR-02 | Solo 3 servicios de negocio | Microservicios finos (uno por función) | Proyecto de una persona en 2 semanas: más servicios suman complejidad operativa sin beneficio real |
| ADR-03 | Reconocimiento de voz en el navegador (Web Speech API) | Enviar audio al servidor (por ejemplo Whisper) | Costo cero, latencia baja y no se transporta audio por la red |
| ADR-04 | Caché compartida en Redis | Caché en memoria de cada instancia | Con varias réplicas, una caché en memoria no se comparte y rompe el principio "sin estado" |
| ADR-05 | Intérprete de intenciones por reglas, con interfaz lista para IA | Solo IA | Funciona sin costo ni dependencia externa; la IA se suma después con las reglas como respaldo |
| ADR-06 | Réplica de lectura de PostgreSQL | Una sola instancia | El historial y los favoritos se leen mucho más de lo que se escriben |
| ADR-07 | Frontend estático en CDN | Servirlo desde el backend | Descarga la carga del backend y acerca los archivos al usuario |
| ADR-08 | Balanceador nginx con descubrimiento de réplicas por DNS | Puerto fijo del gateway; Traefik | nginx ya resuelve réplicas nuevas sin reiniciarse (`resolve`) y es estándar; Traefik añade etiquetas y otro componente que aprender sin beneficio aquí |
| ADR-09 | Límite de peticiones en Redis | Contador en memoria de cada gateway | Con 3 réplicas el límite se respeta exacto entre todas (medido: 180 de 300 peticiones pasaron) |
| ADR-10 | Intérprete híbrido: reglas primero, Claude solo para lo no reconocido, con circuit breaker en Redis | Solo IA; IA primero | Los comandos conocidos siguen instantáneos y gratis; la IA mejora la autonomía sin volverse un punto único de falla; el breaker compartido evita que cada réplica insista contra un servicio caído |

---

# Parte II: Arquitectura de bajo nivel

## 5. Flujo de un comando (secuencia)

Ejemplo: el usuario dice *"Raddan, busca videos de cocina peruana"*.

```mermaid
sequenceDiagram
    actor U as Usuario
    participant FE as Frontend
    participant GW as API Gateway
    participant AS as Servicio de asistente
    participant MS as Servicio de medios
    participant RD as Redis
    participant YT as YouTube API
    participant US as Servicio de usuarios

    U->>FE: "Raddan, busca videos de cocina peruana"
    FE->>FE: Web Speech API → texto<br/>detecta la palabra "Raddan"
    FE->>GW: POST /api/assistant/interpret {texto}
    GW->>GW: valida JWT y rate limit
    GW->>AS: reenvía
    AS-->>FE: {intencion: "youtube_buscar", parametros: {tema: "cocina peruana"}}
    FE->>GW: GET /api/media/youtube/search?q=cocina peruana
    GW->>MS: reenvía
    MS->>RD: GET yt:cocina peruana
    alt acierto de caché
        RD-->>MS: resultados
    else fallo de caché
        MS->>YT: search.list
        YT-->>MS: resultados
        MS->>RD: SET yt:cocina peruana (24 h)
    end
    MS-->>FE: 5 resultados
    FE->>U: muestra tarjetas y lee los títulos en voz alta
    FE--)GW: POST /api/users/me/commands (registro asíncrono)
    GW--)US: guarda intención, éxito y duración
```

## 6. Componentes del servicio de asistente (C4, nivel 3)

```mermaid
flowchart LR
    API["Router HTTP<br/>POST /interpret"] --> H["HybridParser"]
    H --> RP["RuleParser<br/>normalizador + patrones<br/>+ extractor de parámetros"]
    RP -- "reconoce" --> RESP["Respuesta<br/>{intencion, parametros, confianza}"]
    RP -- "desconocido" --> C{"Caché Redis<br/>llm:intent:*"}
    C -- "HIT" --> RESP
    C -- "MISS" --> CB{"CircuitBreaker<br/>(estado en Redis)"}
    CB -- "abierto" --> RESP
    CB -- "cerrado / prueba" --> CL["ClaudeIntentClassifier<br/>salida estructurada · 4 s"]
    CL --> V["Validador<br/>catálogo sin intenciones destructivas"]
    V --> RESP
```

- **Patrón Strategy:** `IntentParser` (reglas) e `IntentClassifier` (IA) son interfaces; el dominio no conoce el SDK.
- **Patrón Chain of Responsibility / fallback:** reglas → caché → IA; ante cualquier fallo queda la respuesta de las reglas.
- **Patrón Circuit Breaker (spec 007):** tras 3 fallos en 60 s no se llama a la IA durante 30 s; luego una sola
  petición de prueba en todo el clúster decide si se cierra o se vuelve a abrir.

## 7. Estructura del código

```
raddan/
├── specs/                  ← fuente de verdad (SDD)
├── docs/                   ← arquitectura, informe
├── frontend/               ← React + Vite + TS
│   └── src/
│       ├── voice/          ← reconocimiento, síntesis, palabra de activación
│       ├── commands/       ← ejecutores de intenciones (sistema, youtube, búsqueda…)
│       ├── components/     ← UI accesible
│       └── api/            ← cliente HTTP
├── services/
│   ├── gateway/
│   ├── users/
│   ├── assistant/
│   └── media/
│       └── app/
│           ├── routers/    ← endpoints HTTP
│           ├── domain/     ← lógica de negocio pura (fácil de probar)
│           ├── adapters/   ← YouTube, Redis, PostgreSQL
│           └── main.py
├── tests/
│   ├── e2e/                ← Playwright
│   └── load/               ← k6
├── infra/                  ← nginx, docker-compose, migraciones
└── .github/workflows/      ← CI/CD
```

Cada servicio sigue una **arquitectura hexagonal ligera**: el dominio no conoce HTTP ni bases de datos,
así que se prueba con pruebas unitarias sin levantar nada externo.

## 8. Modelo de datos

```mermaid
erDiagram
    USUARIOS ||--o| PREFERENCIAS : tiene
    USUARIOS ||--o{ FAVORITOS : guarda
    USUARIOS ||--o{ COMANDOS : ejecuta

    USUARIOS {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar nombre
        timestamptz creado_en
    }
    PREFERENCIAS {
        uuid usuario_id PK, FK
        numeric velocidad_voz
        smallint volumen_defecto
        boolean alto_contraste
        smallint tamano_texto
    }
    FAVORITOS {
        uuid id PK
        uuid usuario_id FK
        varchar tipo "video | pagina | contacto"
        varchar referencia
        varchar titulo
        timestamptz creado_en
    }
    COMANDOS {
        bigint id PK
        uuid usuario_id FK
        text texto_reconocido
        varchar intencion
        boolean exito
        integer duracion_ms
        timestamptz creado_en "clave de partición"
    }
```

**Escalabilidad de la base de datos:**

| Técnica | Dónde | Por qué |
|---|---|---|
| Índices | `comandos(usuario_id, creado_en DESC)`, `favoritos(usuario_id)`, `usuarios(email)` | Las consultas más frecuentes son "el historial reciente de un usuario" y el login |
| Particionado por mes | Tabla `comandos` | Es la tabla que más crece (un registro por comando); las particiones antiguas se archivan sin afectar a las nuevas |
| Réplica de lectura | Historial y favoritos | Separa lecturas y escrituras |
| Pool de conexiones | Cada servicio (y PgBouncer en producción) | Muchas réplicas del backend no deben agotar las conexiones de PostgreSQL |
| Migraciones versionadas | Alembic, en `infra/` | El esquema vive en GitHub junto al código (criterio 14) |

## 9. Contratos de API (resumen)

Todos los endpoints pasan por el gateway con el prefijo `/api`. El contrato completo vive en OpenAPI
(`/docs` de cada servicio).

| Método | Ruta | Servicio | Descripción |
|---|---|---|---|
| POST | `/api/auth/register` | usuarios | Crea una cuenta |
| POST | `/api/auth/login` | usuarios | Devuelve un JWT |
| GET / PUT | `/api/users/me/preferences` | usuarios | Lee o cambia las preferencias |
| GET / POST / DELETE | `/api/users/me/favorites` | usuarios | Gestiona favoritos |
| POST | `/api/users/me/commands` | usuarios | Registra un comando (métricas) |
| GET | `/api/users/me/metrics` | usuarios | Métricas de accesibilidad del usuario |
| POST | `/api/assistant/interpret` | asistente | Frase → intención |
| GET | `/api/media/youtube/search?q=` | medios | Búsqueda de videos con caché |
| GET | `/api/media/web/search?q=` | medios | Búsqueda web con caché |
| GET | `/health` | todos | Estado del servicio (para el balanceador y el monitoreo) |
