"""Initial schema: users, preferences, favorites, refresh tokens and partitioned commands.

Revision ID: 0001
Revises:
Create Date: 2026-12-07
"""

from datetime import date

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

# Monthly partitions created up front (RNF-21). A DEFAULT partition catches anything outside them.
FIRST_MONTH = date(2026, 11, 1)
MONTHS = 14


def _add_month(d: date) -> date:
    return date(d.year + d.month // 12, d.month % 12 + 1, 1)


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto"')  # gen_random_uuid() on older PostgreSQL

    op.execute(
        """
        CREATE TABLE usuarios (
            id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            email         varchar(254) NOT NULL UNIQUE,
            password_hash text NOT NULL,
            nombre        varchar(100) NOT NULL,
            creado_en     timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        """
        CREATE TABLE preferencias (
            usuario_id      uuid PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
            velocidad_voz   numeric(2,1) NOT NULL DEFAULT 1.0 CHECK (velocidad_voz BETWEEN 0.6 AND 1.6),
            volumen_defecto smallint NOT NULL DEFAULT 60 CHECK (volumen_defecto BETWEEN 0 AND 100),
            alto_contraste  boolean NOT NULL DEFAULT false,
            tamano_texto    smallint NOT NULL DEFAULT 20 CHECK (tamano_texto BETWEEN 16 AND 40)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE favoritos (
            id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            tipo       varchar(10) NOT NULL CHECK (tipo IN ('video', 'pagina', 'contacto')),
            referencia varchar(500) NOT NULL,
            titulo     varchar(300) NOT NULL,
            creado_en  timestamptz NOT NULL DEFAULT now(),
            UNIQUE (usuario_id, tipo, referencia)
        )
        """
    )
    op.execute("CREATE INDEX ix_favoritos_usuario_fecha ON favoritos (usuario_id, creado_en DESC)")

    op.execute(
        """
        CREATE TABLE tokens_renovacion (
            hash       char(64) PRIMARY KEY,
            usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            expira_en  timestamptz NOT NULL
        )
        """
    )
    op.execute("CREATE INDEX ix_tokens_usuario ON tokens_renovacion (usuario_id)")

    # The table that grows the most: one row per spoken command. Partitioned by month (RNF-21).
    op.execute(
        """
        CREATE TABLE comandos (
            id               bigint GENERATED ALWAYS AS IDENTITY,
            usuario_id       uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            texto_reconocido varchar(500) NOT NULL,
            intencion        varchar(50) NOT NULL,
            exito            boolean NOT NULL,
            duracion_ms      integer NOT NULL CHECK (duracion_ms >= 0),
            creado_en        timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (id, creado_en)
        ) PARTITION BY RANGE (creado_en)
        """
    )
    op.execute("CREATE INDEX ix_comandos_usuario_fecha ON comandos (usuario_id, creado_en DESC)")

    start = FIRST_MONTH
    for _ in range(MONTHS):
        end = _add_month(start)
        op.execute(
            f"CREATE TABLE comandos_{start:%Y_%m} PARTITION OF comandos "
            f"FOR VALUES FROM ('{start:%Y-%m-%d}') TO ('{end:%Y-%m-%d}')"
        )
        start = end
    op.execute("CREATE TABLE comandos_default PARTITION OF comandos DEFAULT")


def downgrade() -> None:
    for table in ("comandos", "tokens_renovacion", "favoritos", "preferencias", "usuarios"):
        op.execute(f"DROP TABLE IF EXISTS {table} CASCADE")
