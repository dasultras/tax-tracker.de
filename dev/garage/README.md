# Garage

Run `docker compose -f compose.dev.yml up -d --wait garage` and
`docker compose -f compose.dev.yml up --no-deps --exit-code-from garage-init garage-init` for local development. The S3 endpoint is bound to loopback.

For self-hosting, set `GARAGE_RPC_SECRET` to 32 random bytes encoded in hex. Configure
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `DATA_KEY` for the API. Garage key IDs use `GK`
followed by 24 hex digits, and S3 secrets use 64 hex digits.

With the deployment's credentials available in the shell, bootstrap the production bucket once without `compose.dev.yml`:

```sh
export S3_BUCKET="${S3_BUCKET:-tax-tracker}"
export S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:?}" S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:?}"
docker compose up -d --wait garage
NODE_ID=$(docker compose exec -T garage /garage node id -q)
docker compose exec -T garage /garage layout assign -z local -c 1G "$NODE_ID"
docker compose exec -T garage /garage layout apply --version 1
docker compose exec -T garage /garage key import --yes -n tax-tracker "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY"
docker compose exec -T garage /garage bucket create "$S3_BUCKET"
docker compose exec -T garage /garage bucket allow --read --write --key "$S3_ACCESS_KEY_ID" "$S3_BUCKET"
```
