from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    nombre: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10, max_length=200)


class User(BaseModel):
    id: UUID
    email: str
    nombre: str
    creado_en: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    usuario: User


class Preferences(BaseModel):
    velocidad_voz: float = Field(default=1.0, ge=0.6, le=1.6)
    volumen_defecto: int = Field(default=60, ge=0, le=100)
    alto_contraste: bool = False
    tamano_texto: int = Field(default=20, ge=16, le=40)


FavoriteType = Literal["video", "pagina", "contacto"]


class FavoriteCreate(BaseModel):
    tipo: FavoriteType
    referencia: str = Field(min_length=1, max_length=500)
    titulo: str = Field(min_length=1, max_length=300)


class Favorite(FavoriteCreate):
    id: UUID
    creado_en: datetime


class CommandCreate(BaseModel):
    texto_reconocido: str = Field(min_length=1, max_length=500)
    intencion: str = Field(min_length=1, max_length=50)
    exito: bool
    duracion_ms: int = Field(ge=0, le=600_000)


class Command(CommandCreate):
    creado_en: datetime


class IntentCount(BaseModel):
    intencion: str
    total: int


class Metrics(BaseModel):
    desde: datetime
    hasta: datetime
    total_comandos: int
    tasa_exito: float
    mediana_duracion_ms: float | None
    intenciones_frecuentes: list[IntentCount]
