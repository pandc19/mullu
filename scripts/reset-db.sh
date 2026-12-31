#!/usr/bin/env bash
# Drops Mullu's local databases, creates them again and applies the migrations.
# Local only: it knows three names and talks to the container directly.
#   pnpm db:reset test         # the integration tests' database
#   pnpm db:reset e2e          # the browser tests' database
#   pnpm db:reset dev          # the one `pnpm dev` uses; asks to confirm
#   pnpm db:reset all [--yes]
set -euo pipefail
cd "$(dirname "$0")/.."

CONTAINER="${POSTGRES_CONTAINER:-postgres18}"
TARGET="${1:-}"
CONFIRMED="${2:-}"

case "$TARGET" in
  dev | test | e2e) NAMES=("$TARGET") ;;
  all) NAMES=(dev test e2e) ;;
  *) TARGET= ;;
esac
if [ -z "$TARGET" ] || { [ -n "$CONFIRMED" ] && [ "$CONFIRMED" != --yes ]; }; then
  echo "Usage: pnpm db:reset <dev|test|e2e|all> [--yes]" >&2
  exit 1
fi

# The same address the app and the tests use.
url_of() {
  local base=postgresql://mullu_app:mullu_dev_password@localhost:5432
  case "$1" in
    dev)
      local saved=
      if [ -f .env ]; then
        saved="$(sed -n 's/^DATABASE_URL=//p' .env | tail -n 1 | tr -d "\"'")"
      fi
      echo "${DATABASE_URL:-${saved:-$base/mullu-dev}}"
      ;;
    test) echo "${TEST_DATABASE_URL:-$base/mullu-test}" ;;
    e2e) echo "${E2E_DATABASE_URL:-$base/mullu-e2e}" ;;
  esac
}

# Everything is checked before anything is dropped. The address must be this computer's and name
# the database being reset, so a changed .env can't send the migrations somewhere else.
for NAME in "${NAMES[@]}"; do
  if [[ ! "$(url_of "$NAME")" =~ @(localhost|127\.0\.0\.1)(:[0-9]+)?/mullu-$NAME$ ]]; then
    echo "The address for $NAME is not mullu-$NAME on this computer. Nothing was reset." >&2
    exit 1
  fi
  if [ "$NAME" = dev ] && [ "$CONFIRMED" != --yes ]; then
    echo "This deletes everything in mullu-dev: records, accounts and your sign-in."
    ANSWER=
    read -r -p "Type 'dev' to confirm: " ANSWER || true
    if [ "$ANSWER" != dev ]; then
      echo "Nothing was reset." >&2
      exit 1
    fi
  fi
done

for NAME in "${NAMES[@]}"; do
  docker exec "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -q \
    -c "DROP DATABASE IF EXISTS \"mullu-$NAME\" WITH (FORCE)"
done
./scripts/setup-db.sh "$CONTAINER" >/dev/null
for NAME in "${NAMES[@]}"; do
  DATABASE_URL="$(url_of "$NAME")" pnpm exec tsx packages/db/src/migrate.ts >/dev/null
  echo "Reset mullu-$NAME."
done

if [[ " ${NAMES[*]} " == *" dev "* ]]; then
  cat <<'NEXT'

To fill mullu-dev again:
  pnpm import:budget data/Budget.xlsx --commit   # prints the workspace ID
  pnpm owner:create --workspace <id>             # or without --workspace, for an empty budget
NEXT
fi
