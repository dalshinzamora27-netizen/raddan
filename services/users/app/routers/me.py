"""Profile, account deletion and preferences (spec 004, RF-18, RNF-24)."""

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import text

from app.deps import ReadDb, UserId, WriteDb
from app.schemas import Preferences, User

router = APIRouter(prefix="/users/me", tags=["me"])


@router.get("", response_model=User)
async def profile(user_id: UserId, db: WriteDb) -> User:
    async with db.connect() as conn:
        row = (
            await conn.execute(
                text("SELECT id, email, nombre, creado_en FROM usuarios WHERE id = :uid"), {"uid": user_id}
            )
        ).one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return User(**row._mapping)


@router.delete("", status_code=204)
async def delete_account(user_id: UserId, db: WriteDb) -> Response:
    async with db.begin() as conn:
        # ON DELETE CASCADE removes preferences, favorites, tokens and commands (RNF-24).
        await conn.execute(text("DELETE FROM usuarios WHERE id = :uid"), {"uid": user_id})
    return Response(status_code=204)


@router.get("/preferences", response_model=Preferences)
async def get_preferences(user_id: UserId, db: ReadDb) -> Preferences:
    async with db.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT velocidad_voz, volumen_defecto, alto_contraste, tamano_texto "
                    "FROM preferencias WHERE usuario_id = :uid"
                ),
                {"uid": user_id},
            )
        ).one_or_none()
    return Preferences(**row._mapping) if row else Preferences()


@router.put("/preferences", response_model=Preferences)
async def put_preferences(body: Preferences, user_id: UserId, db: WriteDb) -> Preferences:
    async with db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO preferencias (usuario_id, velocidad_voz, volumen_defecto, alto_contraste, tamano_texto) "
                "VALUES (:uid, :velocidad_voz, :volumen_defecto, :alto_contraste, :tamano_texto) "
                "ON CONFLICT (usuario_id) DO UPDATE SET velocidad_voz = EXCLUDED.velocidad_voz, "
                "volumen_defecto = EXCLUDED.volumen_defecto, alto_contraste = EXCLUDED.alto_contraste, "
                "tamano_texto = EXCLUDED.tamano_texto"
            ),
            {"uid": user_id, **body.model_dump()},
        )
    return body
