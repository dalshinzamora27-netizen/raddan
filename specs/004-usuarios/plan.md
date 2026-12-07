# Plan técnico: Spec 004, Usuarios, favoritos, historial y métricas

## 1. Piezas nuevas

| Pieza | Responsabilidad |
|---|---|
| **API Gateway** (`services/gateway/`) | Único punto de entrada público (`/api/*`). Valida el JWT, añade `X-User-Id`, aplica rate limiting (RNF-06) y reenvía al servicio que corresponde. Concentra el CORS. |
| **Servicio de usuarios** (`services/users/`) | Cuentas, sesiones, preferencias, favoritos, historial de comandos y métricas. Único dueño de PostgreSQL. |
| **Réplica de lectura** de PostgreSQL | Recibe las consultas de solo lectura (RNF-20). Replicación física en streaming. |

## 2. Rutas del gateway

| Ruta pública | Servicio interno | ¿Requiere sesión? |
|---|---|---|
| `/api/auth/*` | usuarios `/auth/*` | No |
| `/api/users/*` | usuarios `/users/*` | **Sí** |
| `/api/assistant/*` | asistente `/*` | No (invitados pueden usar Raddan) |
| `/api/media/*` | medios `/*` | No |

- Si llega un JWT válido, el gateway añade `X-User-Id`; si no hay JWT, la petición sigue como invitado (salvo
  `/api/users/*`, que responde 401). Un JWT inválido o vencido siempre responde 401.
- El gateway **elimina** cualquier `X-User-Id` que venga del cliente: solo él puede ponerlo.
- Los servicios internos confían en `X-User-Id` porque solo son accesibles desde la red interna.
- Rate limiting (RNF-06): **180 peticiones por minuto** por usuario (o por IP para invitados), ventana fija en
  Redis. Cada comando de voz hace hasta 3 peticiones (interpretar, buscar, registrar), así que 180 peticiones
  equivalen a los 60 comandos por minuto de la spec 001. Configurable con `RATE_LIMIT_PER_MINUTE`.
- La IP del cliente solo se toma de `CF-Connecting-IP` / `X-Forwarded-For` si `TRUST_PROXY_HEADERS=true`
  (detrás de Cloudflare). Si no, esas cabeceras se ignoran, porque cualquiera podría falsificarlas.
- `GET /health/all` informa el estado de cada servicio interno.

## 3. Autenticación (RF-17)

- Contraseñas con **Argon2id**.
- **Token de acceso**: JWT HS256 de 15 minutos, `sub` = id del usuario. El secreto (`JWT_SECRET`) lo comparten
  el servicio de usuarios (que firma) y el gateway (que verifica).
- **Token de renovación**: valor aleatorio de 256 bits, válido 30 días. En la base solo se guarda su hash
  SHA-256. Cada renovación lo **rota** (el anterior deja de servir).
- Login con rate limiting (RNF-23): 5 intentos fallidos por IP en 15 minutos → 429.

## 4. Base de datos

```
usuarios(id uuid PK, email citext UNIQUE, password_hash, nombre, creado_en)
preferencias(usuario_id PK FK, velocidad_voz, volumen_defecto, alto_contraste, tamano_texto)
favoritos(id uuid PK, usuario_id FK, tipo, referencia, titulo, creado_en)       índice (usuario_id, creado_en)
tokens_renovacion(hash PK, usuario_id FK, expira_en)
comandos(id bigint identity, usuario_id, texto_reconocido, intencion, exito, duracion_ms, creado_en)
         PARTITION BY RANGE (creado_en), PK (id, creado_en), índice (usuario_id, creado_en DESC)
```

- Todas las FK con `ON DELETE CASCADE` (RNF-24: borrar la cuenta borra todo).
- **Particionado** (RNF-21): una partición por mes. La migración crea las de los meses actuales y una
  partición `DEFAULT` como red de seguridad.
- Migraciones con **Alembic**, versionadas en el repositorio.

### Lecturas y escrituras (RNF-20)

El servicio tiene dos conexiones: `DATABASE_URL` (primario) y `DATABASE_READ_URL` (réplica; si no se
define, usa el primario). Las consultas de historial, favoritos y métricas usan la réplica; todo lo demás, el
primario.

**Consistencia:** la réplica puede ir unos milisegundos atrasada. Justo después de guardar un favorito,
la confirmación usa los datos de la escritura, no una lectura de la réplica.

## 5. Endpoints del servicio de usuarios

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/register` | Crea la cuenta y devuelve tokens |
| POST | `/auth/login` | Devuelve tokens |
| POST | `/auth/refresh` | Rota el token de renovación y devuelve tokens nuevos |
| POST | `/auth/logout` | Invalida el token de renovación |
| GET / DELETE | `/users/me` | Perfil / borrar la cuenta |
| GET / PUT | `/users/me/preferences` | Preferencias |
| GET / POST | `/users/me/favorites` | Lista (más recientes primero) / crear |
| DELETE | `/users/me/favorites/{id}` | Borrar |
| POST | `/users/me/commands` | Registrar un comando (respuesta 202) |
| GET | `/users/me/commands?limit=` | Últimos comandos con éxito |
| DELETE | `/users/me/commands` | Borrar el historial |
| GET | `/users/me/metrics?desde=&hasta=` | Métricas agregadas (CA-17.1) |
| GET | `/users/me/metrics.csv?desde=&hasta=` | Exportación CSV (CA-17.2) |

## 6. Infraestructura local

- Solo el gateway (puerto 8000) se expone al anfitrión; los servicios internos solo existen en la red de
  Docker. PostgreSQL usa el puerto 5433 del anfitrión (el 5432 puede estar ocupado por una instalación local).
- `migrate`: contenedor de un solo uso que aplica las migraciones **antes** de arrancar el servicio de
  usuarios. Así varias réplicas del servicio nunca migran a la vez.
- `postgres-replica`: se clona del primario con `pg_basebackup` y queda como *hot standby* de solo lectura.

## 7. Pruebas

- Integración contra un **PostgreSQL real** (base `raddan_test`), porque el particionado y `percentile_cont`
  no existen en SQLite. En el CI se usa un contenedor de servicio de GitHub Actions.
- Gateway: pruebas con servicios internos simulados (`httpx.MockTransport`).
