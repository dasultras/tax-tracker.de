#!/bin/sh
set -eu

export DEV_OIDC_PORT="${DEV_OIDC_PORT:-9090}"
export DEV_GARAGE_PORT="${DEV_GARAGE_PORT:-3900}"
export OIDC_ISSUER="http://127.0.0.1:$DEV_OIDC_PORT/dev-oidc"
export AUTH_ALLOWED_EMAILS="${AUTH_ALLOWED_EMAILS:-alice@tax-tracker.local}"
export DATA_KEY="${DATA_KEY:-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}"
export S3_ENDPOINT="${S3_ENDPOINT:-http://127.0.0.1:$DEV_GARAGE_PORT}"
set -a
. "$(dirname "$0")/../garage/credentials"
set +a

docker compose -f compose.dev.yml up -d --wait oidc garage
docker compose -f compose.dev.yml up --no-deps --exit-code-from garage-init garage-init
exec bun run dev
