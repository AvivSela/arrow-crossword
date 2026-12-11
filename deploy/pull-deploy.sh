#!/usr/bin/env bash
# Deploys origin/main on docker-host when it has moved. Run by crossword-deploy.timer.
# The server runs an installed copy: re-run install.sh after changing this file.
set -euo pipefail

REPO_URL=${REPO_URL:-git@github.com:AvivSela/arrow-crossword.git}
STATE=${STATE_DIRECTORY:-/var/lib/crossword-deploy}
APP=${APP_DIR:-/srv/apps/crossword}
SRC=$STATE/src

[ -d "$SRC/.git" ] || git clone --quiet "$REPO_URL" "$SRC"
git -C "$SRC" fetch --quiet origin main
SHA=$(git -C "$SRC" rev-parse origin/main)
[ "$SHA" != "$(cat "$STATE/deployed" 2>/dev/null || true)" ] || exit 0

git -C "$SRC" checkout --quiet --force --detach "$SHA"
git -C "$SRC" clean --quiet -fdx

set -a
. "$APP/build.env"
set +a
docker build -t "crossword:${SHA::8}" -t crossword:latest \
  --build-arg VITE_SUPABASE_URL --build-arg VITE_SUPABASE_ANON_KEY \
  --build-arg VITE_COMMIT_SHA="$SHA" "$SRC"
docker compose -f "$APP/compose.yaml" up -d --wait
# The container's own healthcheck cannot see a wrong host port mapping (the image listens on 8080,
# ADR 0033). Fail before recording the SHA, so the next check retries.
HOST_PORT=$(docker compose -f "$APP/compose.yaml" port web 8080) || { echo "web publishes no port for container port 8080" >&2; exit 1; }
curl -fsS --max-time 5 -o /dev/null "http://127.0.0.1:${HOST_PORT##*:}/healthz"
echo "$SHA" >"$STATE/deployed"
echo "Deployed $SHA"

# Keep the last 5 commit images.
docker images crossword --format '{{.Tag}}' | { grep -vx latest || true; } | tail -n +6 |
  xargs -r -I{} docker rmi crossword:{} || true
