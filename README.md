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

This starts Next.js, the Elysia API, and the isolated ERiC service:

| Process | Default address | Scope |
| --- | --- | --- |
| Web | `http://localhost:3000` | Homepage; UI mock of the web app with example data under `/app` (shows live API status) |
| API | `http://localhost:3001/api/v1/health` | Versioned HTTP API |
| MCP | `http://localhost:3001/mcp` | Stateless Streamable HTTP, read-only `get_system_status` tool |
| ERiC service | `http://localhost:3002/health` | Process liveness only; native SDK not initialized |

API and ERiC listen on loopback by default. MCP currently exposes no tax data or write operations and has no OAuth flow.
Do not expose these development services publicly. The ERiC service has no native operation endpoints yet.

The MCP endpoint validates Host and Origin headers against the configured API URL and web origin.
Clients must send `Accept: application/json, text/event-stream` and JSON requests.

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
The database schema is intentionally empty until the tax data model is defined. The web app under `/app` is a UI mock:
it renders invented example data from `apps/web/src/lib/mock` and stores nothing. Authentication, storage infrastructure,
Docker deployment, and Playwright tests are added when their first feature needs them.

## Commands

| Command | Purpose |
| --- | --- |
| `bun run check` | TypeScript, Oxlint with zero warnings, Prettier |
| `bun run fix` | Automatic lint and formatting fixes |
| `bun run test` | SDK-independent unit tests |
| `bun run build` | API, ERiC service, Next.js production builds |
| `bun run db:generate` | Generate migrations after editing the Drizzle schema |
| `bun run db:migrate` | Apply generated migrations; no-op before the first migration |
| `bun run eric:extract` | Extract the separately supplied native SDK |
| `bun run test:native` | Native ERiC integration tests; requires SDK and sample files |

CI runs the same `check`, `test`, and `build` commands after a frozen install. Generated code and build output are excluded
from lint/format checks. Existing native test commands remain available in [packages/eric](packages/eric/README.md).

## Configuration

Environment variables are validated in `packages/shared/src/env.ts`. Defaults require no configuration file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | API and ERiC listen address |
| `API_PORT` | `3001` | API listen port |
| `ERIC_PORT` | `3002` | ERiC service listen port |
| `API_URL` | `http://localhost:<API_PORT>` | API URL used by the web server and MCP Host validation |
| `WEB_ORIGIN` | `http://localhost:3000` | Allowed web origin for MCP |
| `DATABASE_PATH` | Absolute repo-root `data/tax-tracker.sqlite` | SQLite file, independent of the working directory |
| `PORT` | `3000` | Next.js listen port; set `WEB_ORIGIN` accordingly when overriding |

Native SDK configuration remains documented in [packages/eric/README.md](packages/eric/README.md).

## Devcontainer

Use VS Code's **Dev Containers: Reopen in Container**. The container provides Node.js and Bun; then run `bun install`.
