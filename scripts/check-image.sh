#!/usr/bin/env bash
# Builds the image and starts it on mullu-e2e, the way the server will. Leaves nothing running.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=mullu-image-check
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

docker build -q -t "$NAME" .
docker run -d --name "$NAME" --memory 384m --add-host host.docker.internal:host-gateway \
  -p 127.0.0.1:3211:3000 \
  -e DATABASE_URL="${IMAGE_DATABASE_URL:-postgresql://mullu_app:mullu_dev_password@host.docker.internal:5432/mullu-e2e}" \
  -e APP_URL=http://localhost:3211 \
  -e BETTER_AUTH_SECRET=only-for-this-check-only-for-this-check \
  "$NAME" >/dev/null

for _ in $(seq 60); do
  STATE=$(docker inspect -f '{{.State.Health.Status}}' "$NAME")
  [ "$STATE" = healthy ] && break
  sleep 1
done
if [ "$STATE" != healthy ]; then
  docker logs "$NAME"
  echo "The image is $STATE" >&2
  exit 1
fi
curl -fsS http://localhost:3211/ | grep -q '<title>Mullu</title>'
[ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3211/api/book)" = 401 ]
echo "healthy, $(docker image inspect -f '{{.Size}}' "$NAME" | awk '{printf "%d MB", $1/1e6}'), \
memory $(docker stats --no-stream --format '{{.MemUsage}}' "$NAME")"
