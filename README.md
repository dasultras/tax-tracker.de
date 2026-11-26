# Tax-Tracker

Technical foundation for a German income tax assistant. Product and architecture planning: [APP.md](APP.md).

## Requirements

- Bun 1.4.2 or newer; the reproducible toolchain version is declared in `package.json`.
- Node.js 22 or newer for Next.js and development tools; CI and the Devcontainer use Node.js 24.
- The native ERiC SDK is only required for native integration tests, not for development or CI.

## Development

```sh
bun install
bun run dev
```

This starts Next.js, the Elysia API, and the isolated ERiC service. The API applies pending database migrations on start.

| Process | Default address | Scope |
| --- | --- | --- |
| Web | `http://localhost:3000` | Homepage; sign-in under `/login`; UI mock of the web app with example data under `/app` (requires a session) |
| API | `http://localhost:3001/api/v1/health` | Versioned HTTP API; Better Auth under `/api/auth/*` |
| MCP | `http://localhost:3001/mcp` | Stateless Streamable HTTP, read-only `get_system_status` tool |
| ERiC service | `http://localhost:3002/health` | Process liveness only; native SDK not initialized |

API and ERiC listen on loopback by default. MCP currently exposes no tax data or write operations and has no OAuth flow.
Do not expose these development services publicly. The ERiC service has no native operation endpoints yet.

The MCP endpoint validates Host and Origin headers against the configured API URL and web origin.
Clients must send `Accept: application/json, text/event-stream` and JSON requests.

### Sign-in

The web app signs in through an OpenID Connect provider via Better Auth. Next.js rewrites `/api/*`, `/mcp` and
`/.well-known/*` to the API, so session cookies stay first-party on the web origin. Only addresses listed in
`AUTH_ALLOWED_EMAILS` can create an account or a session; an empty list rejects every sign-in. Every `/api/v1/*` route
except `/api/v1/health` requires a session.

For local development, `dev/oidc` configures [mock-oauth2-server](https://github.com/navikt/mock-oauth2-server) with an
allowed account (`alice@tax-tracker.local`) and a rejected one (`mallory@tax-tracker.local`):

```sh
sh dev/oidc/start.sh
```

The script starts the `oidc` service from `compose.dev.yml` on port `9090` (override with `DEV_OIDC_PORT`), allows
Alice, and runs `bun run dev`. Stop the provider with `docker compose -f compose.dev.yml down -v`.

## Layout

```text
apps/web          Next.js, Tailwind CSS, typed Eden client
apps/api          Elysia HTTP API and MCP; shared backend services
apps/eric         Separate ERiC service process
packages/shared   Zod contracts, environment validation, Drizzle/SQLite
packages/eric     Existing native ERiC FFI library
scripts           ERiC extraction and code generation
docs              Product and technical documentation
```

The frontend uses the API through Eden, never the database. API handlers and MCP tools call the same backend services.
The database schema holds only the Better Auth tables until the tax data model is defined. The web app under `/app` is a
UI mock: it renders invented example data from `apps/web/src/lib/mock` and stores nothing. Storage infrastructure and
Docker deployment are added when their first feature needs them.

## Commands

| Command | Purpose |
| --- | --- |
| `bun run check` | TypeScript, Oxlint with zero warnings, Oxfmt |
| `bun run fix` | Automatic lint and formatting fixes |
| `bun run test` | SDK-independent unit tests |
| `bun run test:e2e` | Playwright sign-in tests in Chromium; requires the `oidc` service from `compose.dev.yml` |
| `bun run build` | API, ERiC service, Next.js production builds |
| `bun run db:generate` | Generate migrations after editing the Drizzle schema |
| `bun run db:migrate` | Apply generated migrations; the API also applies them on start |
| `bun run eric:extract` | Extract the separately supplied native SDK |
| `bun run test:native` | Native ERiC integration tests; requires SDK and sample files |

CI runs the same `check`, `test`, and `build` commands after a frozen install, and `test:e2e` against the `oidc`
service in a separate job. Generated code and build output are excluded
from lint/format checks. Existing native test commands remain available in [packages/eric](packages/eric/README.md).

## Configuration

Environment variables are validated in `packages/shared/src/env.ts`. Defaults require no configuration file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | API and ERiC listen address |
| `API_PORT` | `3001` | API listen port |
| `ERIC_PORT` | `3002` | ERiC service listen port |
| `API_URL` | `http://localhost:<API_PORT>` | API URL used by the web server and MCP Host validation |
| `WEB_ORIGIN` | `http://localhost:3000` | Allowed web origin for MCP and Better Auth |
| `DATABASE_PATH` | Absolute repo-root `data/tax-tracker.sqlite` | SQLite file, independent of the working directory |
| `PORT` | `3000` | Next.js listen port; set `WEB_ORIGIN` accordingly when overriding |
| `BETTER_AUTH_SECRET` | Better Auth development secret | Session signing key, at least 32 characters; required in production |
| `BETTER_AUTH_URL` | `WEB_ORIGIN` | Public base URL of the sign-in flow; the OIDC redirect URI is `<BETTER_AUTH_URL>/api/auth/callback/oidc` |
| `OIDC_ISSUER` | `http://127.0.0.1:9090/dev-oidc` | OpenID Connect issuer |
| `OIDC_DISCOVERY_URL` | `<OIDC_ISSUER>/.well-known/openid-configuration` | Provider discovery document |
| `OIDC_CLIENT_ID` | `tax-tracker-dev` | OAuth client ID |
| `OIDC_CLIENT_SECRET` | none | OAuth client secret |
| `AUTH_ALLOWED_EMAILS` | empty | Comma-separated email addresses allowed to sign in, case-insensitive |

Native SDK configuration remains documented in [packages/eric/README.md](packages/eric/README.md).

## Devcontainer

Use VS Code's **Dev Containers: Reopen in Container**. The container provides Node.js and Bun; then run `bun install`.
