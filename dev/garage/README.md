# Garage

The `garage-init` service runs [init.sh](init.sh) once Garage is healthy and before `api` starts. It is idempotent:
it assigns the single-node layout, imports the access key, creates `S3_BUCKET`, and grants the key read/write access.

- Self-hosting: `compose.yml` reads `GARAGE_RPC_SECRET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` from `.env`,
  which `bun run init-env` generates. Garage key IDs use `GK` followed by 24 hex digits, and S3 secrets use 64 hex
  digits.
- Development: `bun run dev` starts Garage from `compose.dev.yml` with the checked-in [credentials](credentials) and
  binds the S3 endpoint to loopback.
