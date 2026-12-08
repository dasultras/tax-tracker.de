#!/usr/bin/env bash
set -euo pipefail

image="$1"
prefix="tax-tracker-smoke-$$"
web="$prefix-web"
api="$prefix-api"
eric="$prefix-eric"
script_dir=$(dirname -- "${BASH_SOURCE[0]}")
eric_url="http://127.0.0.1:3002"
trap 'status=$?; for container in "$web" "$api" "$eric"; do
  if ((status)); then docker logs "$container" >&2 || true; fi
  docker rm -f "$container" >/dev/null 2>&1 || true
done' EXIT

certificate=$(docker run --rm --user 0 --entrypoint find "$image" / -xdev -name '*.pfx' -print -quit)
if [[ -n "$certificate" ]]; then
  echo "Image contains certificate files" >&2
  exit 1
fi

docker run -d --name "$web" "$image" >/dev/null
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export BETTER_AUTH_SECRET
docker run -d --name "$api" -e HOST=0.0.0.0 -e API_PORT=3001 -e DATABASE_PATH=/app/data/tax-tracker.sqlite \
  -e BETTER_AUTH_SECRET "$image" bun run apps/api/dist/index.js >/dev/null
docker run -d --name "$eric" --read-only --tmpfs /tmp -e HOST=0.0.0.0 -e ERIC_PORT=3002 \
  "$image" bun run apps/eric/dist/index.js >/dev/null

get() {
  docker exec "$1" bun -e \
    'const r = await fetch(process.argv[1], { signal: AbortSignal.timeout(5000) }); if (!r.ok) process.exit(1); console.log(await r.text())' \
    "$2"
}

wait_for_http() {
  for _ in {1..15}; do
    get "$1" "$2" >/dev/null 2>&1 && return
    sleep 1
  done
  echo "Health check failed for $1 at $2" >&2
  return 1
}

wait_for_http "$web" http://127.0.0.1:3000/login
wait_for_http "$api" http://127.0.0.1:3001/api/v1/health
if [[ -n "${ERIC_HERSTELLER_ID:-}" ]]; then
  if ! docker exec "$api" grep -Fq "\"$ERIC_HERSTELLER_ID\"" /app/apps/api/dist/index.js; then
    echo "API bundle is missing the baked ERIC_HERSTELLER_ID" >&2
    exit 1
  fi
fi
wait_for_http "$eric" "$eric_url/health"
get "$eric" "$eric_url/finanzaemter" | grep -q '"landNr":"'
get "$eric" "$eric_url/health" | grep -q '"native":"ready"'
docker exec -i --workdir /app/packages/eric "$eric" bun run - "$eric_url" \
  < "$script_dir/../packages/eric/test/validate-image.ts"
echo "Tax-Tracker image smoke test passed: $image"
