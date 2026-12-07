"""Dependencies shared by the routers."""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException, Request
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncEngine

from app.config import Settings


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_write_db(request: Request) -> AsyncEngine:
    return request.app.state.write_engine


def get_read_db(request: Request) -> AsyncEngine:
    return request.app.state.read_engine


def get_redis(request: Request) -> Redis:
    return request.app.state.redis


def current_user_id(x_user_id: Annotated[str | None, Header()] = None) -> UUID:
    """The gateway validates the JWT and sets X-User-Id; this service is only reachable internally."""
    if not x_user_id:
        raise HTTPException(status_code=401, detail="Sesión requerida")
    try:
        return UUID(x_user_id)
    except ValueError as error:
        raise HTTPException(status_code=401, detail="Sesión inválida") from error


SettingsDep = Annotated[Settings, Depends(get_settings)]
WriteDb = Annotated[AsyncEngine, Depends(get_write_db)]
ReadDb = Annotated[AsyncEngine, Depends(get_read_db)]
RedisDep = Annotated[Redis, Depends(get_redis)]
UserId = Annotated[UUID, Depends(current_user_id)]
