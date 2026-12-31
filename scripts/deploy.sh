#!/usr/bin/env bash
# Moves the staging branch to the latest main. Coolify deploys that branch, and nothing else.
#   pnpm deploy:staging           shows what would go out, then asks
#   pnpm deploy:staging --check   only shows it
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  '' | --check) ;;
  *) echo "Usage: pnpm deploy:staging [--check]" >&2; exit 1 ;;
esac

git fetch --quiet --prune origin
NEW=$(git rev-parse origin/main)
OLD=$(git rev-parse --verify --quiet refs/remotes/origin/staging || true)
if [ "$NEW" = "$OLD" ]; then
  echo "Staging already has the latest main."
  exit 0
fi
if [ -z "$OLD" ]; then
  echo "First deploy: the staging branch will be created at"
  git log -1 --format='  %h %s' "$NEW"
else
  if ! git merge-base --is-ancestor "$OLD" "$NEW"; then
    echo "staging has commits that are not in main. Bring them to main with a pull request first." >&2
    exit 1
  fi
  echo "Going out:"
  git log --reverse --format='  %h %s' "$OLD..$NEW"
  if ! git diff --quiet "$OLD" "$NEW" -- packages/db/migrations; then
    echo "It changes the database. Check that today's backup is in Spaces."
  fi
fi

# Coolify does not wait for the checks, so this does.
CI=$(gh run list --workflow ci.yml --branch main --commit "$NEW" --limit 1 \
  --json status,conclusion --jq '.[0] | "\(.status) \(.conclusion)"' 2>/dev/null)
if [ "$CI" != 'completed success' ]; then
  echo "The checks of main have not passed yet (${CI:-not found}). Nothing was deployed." >&2
  exit 1
fi
echo "Checks passed."
[ "${1:-}" = --check ] && exit 0

read -r -p "Deploy to staging? [y/N] " ANSWER
if [ "$ANSWER" != y ]; then
  echo "Nothing was deployed."
  exit 0
fi
# Without force: GitHub refuses it if someone moved the branch meanwhile.
git push --quiet origin "$NEW:refs/heads/staging"
echo "Sent. Follow it in Coolify."
