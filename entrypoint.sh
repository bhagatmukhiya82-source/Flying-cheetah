#!/bin/sh
set -e

export N8N_PORT="${N8N_PORT:-${PORT:-5678}}"

exec /docker-entrypoint.sh "$@"
