#!/bin/sh
set -eu

export DEV_OIDC_PORT="${DEV_OIDC_PORT:-9090}"
export OIDC_ISSUER="http://127.0.0.1:$DEV_OIDC_PORT/dev-oidc"
export AUTH_ALLOWED_EMAILS="${AUTH_ALLOWED_EMAILS:-alice@tax-tracker.local}"
export DATA_KEY="${DATA_KEY:-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}"

docker compose -f compose.dev.yml up -d --wait oidc
exec bun run dev
