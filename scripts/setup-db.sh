#!/usr/bin/env bash
# Creates the Mullu role and the local databases inside an existing Postgres container.
# Safe to re-run: whatever already exists is left untouched.
# Usage: ./scripts/setup-db.sh [container] [password]
set -euo pipefail

CONTAINER="${1:-postgres18}"
PASSWORD="${2:-mullu_dev_password}"
ROLE=mullu_app

sql() { docker exec "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 "$@"; }

if [ "$(sql -Atc "SELECT 1 FROM pg_roles WHERE rolname = '$ROLE'")" != "1" ]; then
  # Never a superuser and never BYPASSRLS, or row-level security would not apply.
  sql -c "CREATE ROLE $ROLE LOGIN PASSWORD '$PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;"
fi

for DATABASE in mullu-dev mullu-test mullu-e2e; do
  if [ "$(sql -Atc "SELECT 1 FROM pg_database WHERE datname = '$DATABASE'")" != "1" ]; then
    sql -c "CREATE DATABASE \"$DATABASE\" OWNER $ROLE;"
    sql -c "REVOKE ALL ON DATABASE \"$DATABASE\" FROM PUBLIC;"
  fi
done
echo "ready: mullu-dev, mullu-test and mullu-e2e"
