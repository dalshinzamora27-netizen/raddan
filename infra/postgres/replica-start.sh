#!/bin/sh
# Read replica: the first time, copies the primary with pg_basebackup; then runs as a hot standby.
set -e

DATA=/var/lib/postgresql/data

if [ ! -s "$DATA/PG_VERSION" ]; then
  echo "Copiando el primario con pg_basebackup..."
  until pg_basebackup -h postgres -U replicator -D "$DATA" -Fp -Xs -R; do
    echo "Primario no disponible todavía; reintentando en 2 s"
    sleep 2
  done
  chmod 0700 "$DATA"
fi

exec postgres
