#!/usr/bin/env bash
set -euo pipefail

image="$1"
container="eric-smoke-$$"
script_dir=$(dirname -- "${BASH_SOURCE[0]}")
service_url="http://127.0.0.1:3002"
trap 'status=$?; if ((status)); then docker logs "$container" >&2 || true; fi; docker rm -f "$container" >/dev/null 2>&1 || true' EXIT

certificate=$(docker run --rm --user 0 --entrypoint find "$image" / -xdev -name '*.pfx' -print -quit)
if [[ -n "$certificate" ]]; then
  echo "Image contains certificate files" >&2
  exit 1
fi

docker run -d --name "$container" --read-only --tmpfs /tmp -e HOST=0.0.0.0 -e ERIC_PORT=3002 "$image" >/dev/null

get() {
  docker exec "$container" bun -e \
    'const r = await fetch(process.argv[1], { signal: AbortSignal.timeout(5000) }); if (!r.ok) process.exit(1); console.log(await r.text())' \
    "$service_url$1"
}

for _ in {1..15}; do
  get /health >/dev/null 2>&1 && break
  sleep 1
done

get /finanzaemter | grep -q '"landNr":"'
get /health | grep -q '"native":"ready"'
docker exec -i --workdir /app/packages/eric "$container" bun run - "$service_url" \
  < "$script_dir/../packages/eric/test/validate-image.ts"
echo "ERiC image smoke test passed: $image"
