# Garage

Run `docker compose -f compose.dev.yml up -d --wait garage` and
`docker compose -f compose.dev.yml up --no-deps --exit-code-from garage-init garage-init` for local development. The S3 endpoint is bound to loopback.

For self-hosting, set `GARAGE_RPC_SECRET` to 32 random bytes encoded in hex. Configure
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `DATA_KEY` for the API. Garage key IDs use `GK`
followed by 24 hex digits, and S3 secrets use 64 hex digits.

With the deployment's credentials available in the shell, bootstrap the production bucket once:

```sh
export GARAGE_RPC_SECRET="${GARAGE_RPC_SECRET:?}"
export S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:?}" S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:?}"
docker compose up -d --wait garage
docker compose -f compose.yml -f compose.dev.yml run --build --rm --no-deps \
  -e S3_ACCESS_KEY_ID -e S3_SECRET_ACCESS_KEY garage-init
```
