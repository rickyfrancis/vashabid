#!/usr/bin/env bash
# The coordination Postgres (one container, one database per worker).
#   scripts/coord/db.sh up | create <name> | drop <name> | list
set -euo pipefail
source "$(dirname "$0")/env.sh"
case ${1:-} in
  up)
    docker start "$PG_CONTAINER" >/dev/null 2>&1 || docker run -d --name "$PG_CONTAINER" \
      -e POSTGRES_USER=payload -e POSTGRES_PASSWORD=payload -e POSTGRES_DB=vashabid_dev \
      -p 127.0.0.1:$PG_PORT:5432 -v vashabid-coord-pgdata:/var/lib/postgresql/data postgres:16-alpine >/dev/null
    for _ in $(seq 60); do docker exec "$PG_CONTAINER" pg_isready -U payload >/dev/null 2>&1 && break; sleep 1; done
    docker exec "$PG_CONTAINER" pg_isready -U payload ;;
  create) docker exec "$PG_CONTAINER" createdb -U payload "vashabid_$2" && echo "created vashabid_$2" ;;
  drop) docker exec "$PG_CONTAINER" dropdb -U payload --if-exists "vashabid_$2" && echo "dropped vashabid_$2" ;;
  list) docker exec "$PG_CONTAINER" psql -U payload -d vashabid_dev -Atc "select datname from pg_database where datname like 'vashabid_%'" ;;
  *) echo "usage: $0 up | create <name> | drop <name> | list" >&2; exit 1 ;;
esac
