"""Registration, login, token refresh and logout (spec 004, RF-17, RNF-23)."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection

from app.deps import RedisDep, SettingsDep, WriteDb
from app.schemas import LoginRequest, RefreshRequest, RegisterRequest, TokenResponse, User
from app.security import (
    create_access_token,
    hash_password,
    hash_refresh_token,
    new_refresh_token,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])


async def _issue_tokens(conn: AsyncConnection, user: User, settings) -> TokenResponse:
    # Housekeeping: drop this user's expired refresh tokens before adding a new one.
    await conn.execute(
        text("DELETE FROM tokens_renovacion WHERE usuario_id = :uid AND expira_en <= now()"), {"uid": user.id}
    )
    refresh = new_refresh_token()
    await conn.execute(
        text("INSERT INTO tokens_renovacion (hash, usuario_id, expira_en) VALUES (:hash, :uid, :exp)"),
        {
            "hash": hash_refresh_token(refresh),
            "uid": user.id,
            "exp": datetime.now(UTC) + timedelta(days=settings.refresh_token_days),
        },
    )
    return TokenResponse(
        access_token=create_access_token(user.id, settings.jwt_secret, settings.access_token_minutes),
        refresh_token=refresh,
        expires_in=settings.access_token_minutes * 60,
        usuario=user,
    )


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/register", response_model=TokenResponse, status_code=201)
async def register(body: RegisterRequest, db: WriteDb, settings: SettingsDep) -> TokenResponse:
    async with db.begin() as conn:
        try:
            row = (
                await conn.execute(
                    text(
                        "INSERT INTO usuarios (email, password_hash, nombre) VALUES (:email, :hash, :nombre) "
                        "RETURNING id, email, nombre, creado_en"
                    ),
                    {"email": body.email.lower(), "hash": hash_password(body.password), "nombre": body.nombre},
                )
            ).one()
        except IntegrityError as error:
            raise HTTPException(status_code=409, detail="Ese correo ya está registrado") from error
        user = User(**row._mapping)
        await conn.execute(text("INSERT INTO preferencias (usuario_id) VALUES (:uid)"), {"uid": user.id})
        return await _issue_tokens(conn, user, settings)


@router.post("/login", response_model=TokenResponse)
async def login(
    body: LoginRequest, request: Request, db: WriteDb, redis: RedisDep, settings: SettingsDep
) -> TokenResponse:
    failures_key = f"login:fail:{_client_ip(request)}"
    failures = int(await redis.get(failures_key) or 0)
    if failures >= settings.login_max_failures:
        raise HTTPException(status_code=429, detail="Demasiados intentos. Espera 15 minutos.")

    async with db.begin() as conn:
        row = (
            await conn.execute(
                text("SELECT id, email, nombre, creado_en, password_hash FROM usuarios WHERE email = :email"),
                {"email": body.email.lower()},
            )
        ).one_or_none()

        if not verify_password(body.password, row.password_hash if row else None):
            await redis.incr(failures_key)
            await redis.expire(failures_key, settings.login_window_seconds)
            raise HTTPException(status_code=401, detail="Correo o contraseña incorrectos")

        await redis.delete(failures_key)
        user = User(id=row.id, email=row.email, nombre=row.nombre, creado_en=row.creado_en)
        return await _issue_tokens(conn, user, settings)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: WriteDb, settings: SettingsDep) -> TokenResponse:
    async with db.begin() as conn:
        # Rotation: the old token is deleted in the same statement that reads it.
        row = (
            await conn.execute(
                text(
                    "DELETE FROM tokens_renovacion WHERE hash = :hash AND expira_en > now() RETURNING usuario_id"
                ),
                {"hash": hash_refresh_token(body.refresh_token)},
            )
        ).one_or_none()
        if row is None:
            raise HTTPException(status_code=401, detail="Sesión vencida")
        user_row = (
            await conn.execute(
                text("SELECT id, email, nombre, creado_en FROM usuarios WHERE id = :uid"), {"uid": row.usuario_id}
            )
        ).one()
        return await _issue_tokens(conn, User(**user_row._mapping), settings)


@router.post("/logout", status_code=204)
async def logout(body: RefreshRequest, db: WriteDb) -> Response:
    async with db.begin() as conn:
        await conn.execute(
            text("DELETE FROM tokens_renovacion WHERE hash = :hash"), {"hash": hash_refresh_token(body.refresh_token)}
        )
    return Response(status_code=204)
