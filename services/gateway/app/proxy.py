"""Single public entry point: routing, authentication, identity header and rate limiting (spec 004)."""

import time

import httpx
import jwt
from fastapi import APIRouter, HTTPException, Request, Response
from redis.asyncio import Redis

from app.config import Settings

router = APIRouter()

# public prefix -> (internal service, path prefix inside that service)
ROUTES: dict[str, tuple[str, str]] = {
    "auth": ("users", "/auth"),
    "users": ("users", "/users"),
    "assistant": ("assistant", ""),
    "media": ("media", ""),
}
REQUIRES_SESSION = {"users"}

REQUEST_HEADERS = {"content-type", "accept", "accept-language"}
RESPONSE_HEADERS = {"content-type", "content-disposition", "x-cache", "retry-after"}


def client_ip(request: Request, settings: Settings) -> str:
    if settings.trust_proxy_headers:
        forwarded = request.headers.get("cf-connecting-ip") or request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def authenticate(request: Request, settings: Settings) -> str | None:
    """Returns the user id from a valid JWT, None for guests. An invalid or expired JWT is a 401."""
    header = request.headers.get("authorization", "")
    if not header:
        return None
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=401, detail="Sesión inválida")
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})
    except jwt.ExpiredSignatureError as error:
        raise HTTPException(status_code=401, detail="Sesión vencida") from error
    except jwt.InvalidTokenError as error:
        raise HTTPException(status_code=401, detail="Sesión inválida") from error
    return str(claims["sub"])


async def enforce_rate_limit(redis: Redis, identity: str, limit: int) -> None:
    """Fixed one-minute window per user or IP (RNF-06)."""
    window = int(time.time() // 60)
    key = f"rl:{identity}:{window}"
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, 60)
    if count > limit:
        retry_after = str(60 - int(time.time()) % 60)
        raise HTTPException(
            status_code=429, detail="Demasiadas peticiones", headers={"Retry-After": retry_after}
        )


@router.api_route("/api/{service}/{path:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def proxy(service: str, path: str, request: Request) -> Response:
    settings: Settings = request.app.state.settings
    route = ROUTES.get(service)
    if route is None:
        raise HTTPException(status_code=404, detail="Ruta desconocida")
    target, prefix = route

    user_id = authenticate(request, settings)
    if service in REQUIRES_SESSION and user_id is None:
        raise HTTPException(status_code=401, detail="Sesión requerida")

    ip = client_ip(request, settings)
    await enforce_rate_limit(request.app.state.redis, f"user:{user_id}" if user_id else f"ip:{ip}",
                             settings.rate_limit_per_minute)

    # Headers are rebuilt from scratch: a client can never send its own X-User-Id.
    headers = {k: v for k, v in request.headers.items() if k.lower() in REQUEST_HEADERS}
    headers["X-Forwarded-For"] = ip
    if user_id:
        headers["X-User-Id"] = user_id

    url = f"{settings.upstreams[target]}{prefix}/{path}"
    http: httpx.AsyncClient = request.app.state.http
    try:
        upstream = await http.request(
            request.method, url, params=request.query_params, content=await request.body(), headers=headers
        )
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Servicio no disponible") from error

    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers={k: v for k, v in upstream.headers.items() if k.lower() in RESPONSE_HEADERS},
    )
