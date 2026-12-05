#!/bin/sh
set -e

export N8N_PORT="${N8N_PORT:-${PORT:-5678}}"
echo "[n8n-cloud] Booting n8n on 0.0.0.0:${N8N_PORT} (DB=${DB_POSTGRESDB_HOST:-sqlite} schema=${DB_POSTGRESDB_SCHEMA:-default})"

exec /docker-entrypoint.sh "$@"
