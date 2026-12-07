"""Command history and accessibility metrics (spec 004, RF-20, RF-21)."""

import csv
import io
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Query, Response
from sqlalchemy import text

from app.deps import ReadDb, UserId, WriteDb
from app.schemas import Command, CommandCreate, IntentCount, Metrics

router = APIRouter(prefix="/users/me", tags=["commands"])

DEFAULT_METRICS_DAYS = 30


@router.post("/commands", status_code=202)
async def log_command(body: CommandCreate, user_id: UserId, db: WriteDb) -> Response:
    async with db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO comandos (usuario_id, texto_reconocido, intencion, exito, duracion_ms) "
                "VALUES (:uid, :texto_reconocido, :intencion, :exito, :duracion_ms)"
            ),
            {"uid": user_id, **body.model_dump()},
        )
    return Response(status_code=202)


@router.get("/commands", response_model=list[Command])
async def recent_commands(
    user_id: UserId, db: ReadDb, limit: Annotated[int, Query(ge=1, le=50)] = 5
) -> list[Command]:
    async with db.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT texto_reconocido, intencion, exito, duracion_ms, creado_en FROM comandos "
                "WHERE usuario_id = :uid AND exito ORDER BY creado_en DESC LIMIT :limit"
            ),
            {"uid": user_id, "limit": limit},
        )
        return [Command(**row._mapping) for row in rows]


@router.delete("/commands", status_code=204)
async def delete_history(user_id: UserId, db: WriteDb) -> Response:
    async with db.begin() as conn:
        await conn.execute(text("DELETE FROM comandos WHERE usuario_id = :uid"), {"uid": user_id})
    return Response(status_code=204)


def _range(desde: datetime | None, hasta: datetime | None) -> tuple[datetime, datetime]:
    end = hasta or datetime.now(UTC)
    start = desde or end - timedelta(days=DEFAULT_METRICS_DAYS)
    return start, end


@router.get("/metrics", response_model=Metrics)
async def metrics(
    user_id: UserId, db: ReadDb, desde: datetime | None = None, hasta: datetime | None = None
) -> Metrics:
    start, end = _range(desde, hasta)
    params = {"uid": user_id, "desde": start, "hasta": end}
    where = "usuario_id = :uid AND creado_en >= :desde AND creado_en < :hasta"
    async with db.connect() as conn:
        summary = (
            await conn.execute(
                text(
                    "SELECT count(*) AS total, coalesce(avg(exito::int), 0) AS tasa_exito, "
                    "percentile_cont(0.5) WITHIN GROUP (ORDER BY duracion_ms) AS mediana "
                    f"FROM comandos WHERE {where}"
                ),
                params,
            )
        ).one()
        top = await conn.execute(
            text(
                f"SELECT intencion, count(*) AS total FROM comandos WHERE {where} "
                "GROUP BY intencion ORDER BY total DESC, intencion LIMIT 5"
            ),
            params,
        )
        frequent = [IntentCount(intencion=row.intencion, total=row.total) for row in top]

    return Metrics(
        desde=start,
        hasta=end,
        total_comandos=summary.total,
        tasa_exito=round(float(summary.tasa_exito), 4),
        mediana_duracion_ms=summary.mediana,
        intenciones_frecuentes=frequent,
    )


@router.get("/metrics.csv")
async def metrics_csv(
    user_id: UserId, db: ReadDb, desde: datetime | None = None, hasta: datetime | None = None
) -> Response:
    start, end = _range(desde, hasta)
    async with db.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT creado_en, intencion, exito, duracion_ms, texto_reconocido FROM comandos "
                "WHERE usuario_id = :uid AND creado_en >= :desde AND creado_en < :hasta ORDER BY creado_en"
            ),
            {"uid": user_id, "desde": start, "hasta": end},
        )
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(["fecha", "intencion", "exito", "duracion_ms", "texto"])
        for row in rows:
            writer.writerow(
                [row.creado_en.isoformat(), row.intencion, int(row.exito), row.duracion_ms, row.texto_reconocido]
            )

    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="raddan-metricas.csv"'},
    )
