"""Favorites (spec 004, RF-19)."""

from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import text

from app.deps import ReadDb, UserId, WriteDb
from app.schemas import Favorite, FavoriteCreate

router = APIRouter(prefix="/users/me/favorites", tags=["favorites"])

MAX_FAVORITES = 200


@router.get("", response_model=list[Favorite])
async def list_favorites(user_id: UserId, db: ReadDb) -> list[Favorite]:
    async with db.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT id, tipo, referencia, titulo, creado_en FROM favoritos "
                "WHERE usuario_id = :uid ORDER BY creado_en DESC LIMIT :limit"
            ),
            {"uid": user_id, "limit": MAX_FAVORITES},
        )
        return [Favorite(**row._mapping) for row in rows]


@router.post("", response_model=Favorite, status_code=201)
async def create_favorite(body: FavoriteCreate, user_id: UserId, db: WriteDb) -> Favorite:
    async with db.begin() as conn:
        # Saving the same video twice updates the title instead of creating a duplicate.
        row = (
            await conn.execute(
                text(
                    "INSERT INTO favoritos (usuario_id, tipo, referencia, titulo) "
                    "VALUES (:uid, :tipo, :referencia, :titulo) "
                    "ON CONFLICT (usuario_id, tipo, referencia) DO UPDATE SET titulo = EXCLUDED.titulo "
                    "RETURNING id, tipo, referencia, titulo, creado_en"
                ),
                {"uid": user_id, **body.model_dump()},
            )
        ).one()
    return Favorite(**row._mapping)


@router.delete("/{favorite_id}", status_code=204)
async def delete_favorite(favorite_id: UUID, user_id: UserId, db: WriteDb) -> Response:
    async with db.begin() as conn:
        # Filtering by usuario_id too: nobody can delete someone else's favorite (RNF-22).
        result = await conn.execute(
            text("DELETE FROM favoritos WHERE id = :id AND usuario_id = :uid"), {"id": favorite_id, "uid": user_id}
        )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Favorito no encontrado")
    return Response(status_code=204)
