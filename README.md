# Tax-Tracker

German income tax assistant for tax years 2022–2025. Product and architecture planning: [APP.md](APP.md).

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
| Web | `http://localhost:3000` | Homepage; `/login` & `/consent`; session-gated web app (`/app`, `/app/profil`, `/app/belege`, `/app/erklaerung`; `/app/zertifikate` remains a UI mock until M5) |
| API | `http://localhost:3001/api/v1/health` | Versioned HTTP API (`/profile`, `/documents`, `/years`, `/entries`, `/validate`, `/preview.pdf`); Better Auth under `/api/auth/*` |
| MCP | `http://localhost:3000/mcp` | OAuth-protected, stateless Streamable HTTP (`mcp:status` for status; `mcp:tax:read` for Class C reads, rates, documents metadata & derivation; `mcp:tax:write` for entry CRUD, year settings & ERiC validation; `tax-tracker://guide` resource) |
| ERiC service | `http://localhost:3002/health` | Internal serialized ERiC 44.3.6.0 service (`/validate`, `/checks`, `/finanzaemter`); lazy SDK initialization |

API and ERiC listen on loopback by default. MCP exposes only Class C tax data and never Class B profile values or file contents.
Do not expose these development services publicly.

### Sign-in

The web app signs in through an OpenID Connect provider via Better Auth. `apps/web/src/proxy.ts` forwards `/api/*`,
`/mcp`, and `/.well-known/*` to `API_URL` at runtime, so session cookies stay first-party on the web origin. Only
verified email addresses (`email_verified: true`) can create an account or a session. The default `allowlist` mode
requires an address in `AUTH_ALLOWED_EMAILS` and rejects every sign-in if the list is empty. Set `AUTH_ACCESS_MODE=oidc`
only when the identity provider restricts access to this OAuth client to the intended users.
Identity providers that omit `email_verified` require a custom
`mapProfileToUser` mapping in `apps/api/src/auth.ts`. Every `/api/v1/*` route except `/api/v1/health` requires a
session.

For local development, `dev/oidc` configures [mock-oauth2-server](https://github.com/navikt/mock-oauth2-server) with an
allowed account (`alice@tax-tracker.local`) and a rejected one (`mallory@tax-tracker.local`):

```sh
bun run dev/oidc/start.ts
```

The script starts the `oidc` service from `compose.dev.yml` on port `9090` (override with `DEV_OIDC_PORT`), allows
Alice, and runs `bun run dev`. Stop the provider with `docker compose -f compose.dev.yml down -v`.

### MCP authorization

Connect a client to `<BETTER_AUTH_URL>/mcp`. The endpoint advertises its protected-resource metadata in the
`WWW-Authenticate` header. Follow that document to authorization-server discovery, request the advertised resource
and scope using Authorization Code with S256 PKCE, and sign in at `/login`. At `/consent`, approve or deny the
client's permissions. Send the resulting access token as `Authorization: Bearer <token>` and use
`Accept: application/json, text/event-stream` for JSON requests. MCP access follows the email allowlist. The API
checks any `Origin` header against the configured API and public web addresses.

Client ID Metadata Documents (CIMD) are enabled by default, with `MCP_ALLOW_DCR=false` keeping the public registration
endpoint disabled. Set `MCP_ALLOW_DCR=true` only for older clients that require Dynamic Client Registration (DCR).
Registered clients still need an allowlisted user to grant access.

The live HTTPS tunnel test confirmed OAuth discovery, the unauthenticated `401` challenge, and CIMD sign-in with
S256 PKCE for Claude and OpenAI Codex. Claude also ran status, tax read/write, and validation tools successfully.
The run used `mcp:status` and `mcp:tax` before the scope split. API and Playwright tests cover the split scopes,
server-side consent signature verification, `instructions`, and `tax-tracker://guide`. The ChatGPT Web custom app
was not separately retested live.

For an HTTPS tunnel test, use the tunnel origin for both `BETTER_AUTH_URL` and `WEB_ORIGIN`, and register the
matching OIDC callback with your identity provider.
See [ChatGPT authentication](https://developers.openai.com/plugins/build/auth) and
[Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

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
The SQLite schema stores Better Auth tables plus the 6 tax tables (`certificates`, `profiles`, `tax_years`, `documents`,
`entries`, `submissions`); Class B profile data (`profiles.data_enc`) and all uploaded receipts in Garage S3 are
encrypted with AES-256-GCM (`DATA_KEY`, AAD `profiles:<user_id>` and `documents:<user_id>`).

The web app and MCP support entry capture, Garage receipt links, annual filing status with deadlines, and ERiC
validation. The declaration preview covers ESt 1 A and Anlagen N, KAP, SO, SA, VOR, Sonstiges and Mob. Mid-year
church-tax changes are supported for NRW. Certificate uploads and ELSTER transmission are planned for M5.

## Docker Compose

`compose.yml` runs `web`, `api`, the read-only `eric` service, and self-hosted `garage` (S3) on internal networks using
the published GHCR image (ERiC native libraries are never baked into the image and are mounted read-only via
`ERIC_HOST_DIR`). See [dev/garage/README.md](dev/garage/README.md) for Garage bootstrap details. Create `.env` from
[`.env.example`](.env.example) with `bun run init-env`: it generates random secrets and keys, asks for
`OIDC_CLIENT_SECRET` (or reads it from the environment when not run in a terminal), and writes the file with mode `600`
(`-- --output PATH` writes elsewhere, `-- --force` overwrites an existing file). Then review your instance settings in
`.env`:

- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (`https://` except `localhost`/loopback), `WEB_ORIGIN`
- `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `AUTH_ALLOWED_EMAILS` (allowlist mode)
- `DATA_KEY` (32-byte key as 64-char hex or base64, required by `api` for encrypted Class B profiles and receipts)
- `GARAGE_RPC_SECRET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (required by `garage` and `api` for encrypted receipt storage)
- `ERIC_HOST_DIR` (optional, defaults to `./vendor/eric/ERiC-44.3.6.0/Linux-x86_64`)

```sh
docker compose up -d
```

For local development only (builds locally, exposes Dev-OIDC and Garage on loopback with checked-in dev credentials —
never use for self-hosting):

```sh
docker compose -f compose.yml -f compose.dev.yml up --build -d
```

## Commands

| Command | Purpose |
| --- | --- |
| `bun run check` | TypeScript, Oxlint with zero warnings, Oxfmt |
| `bun run fix` | Automatic lint and formatting fixes |
| `bun run test` | SDK-independent unit tests |
| `bun run test:e2e` | Playwright E2E tests (auth, MCP OAuth & tax tools, profile, receipts, tax entries, filing status, validation/PDF) in Chromium; requires `oidc` and `garage-init` from `compose.dev.yml` |
| `bun run build` | API, ERiC service, Next.js production builds |
| `bun run db:generate` | Generate migrations after editing the Drizzle schema |
| `bun run db:migrate` | Apply generated migrations; the API also applies them on start |
| `bun run init-env` | Create `.env` from `.env.example` with generated secrets |
| `bun run eric:extract` | Extract the separately supplied native SDK |
| `bun run test:native` | Native ERiC integration tests; requires SDK and sample files |

CI runs the same `check`, `test`, and `build` commands after a frozen install, and `test:e2e` against the `oidc` and
`garage` services in a separate job. Generated code and build output are excluded
from lint/format checks. Existing native test commands remain available in [packages/eric](packages/eric/README.md).

## Configuration

Environment variables are validated in `packages/shared/src/env.ts`. Defaults require no configuration file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | API and ERiC listen address |
| `API_PORT` | `3001` | API listen port |
| `ERIC_PORT` | `3002` | ERiC service listen port |
| `API_URL` | `http://localhost:<API_PORT>` | API URL used by the web server |
| `ERIC_URL` | `http://localhost:<ERIC_PORT>` | Internal ERiC service URL used by the API |
| `WEB_ORIGIN` | `http://localhost:3000` | Allowed web origin for MCP and Better Auth |
| `DATABASE_PATH` | Absolute repo-root `data/tax-tracker.sqlite` | SQLite file, independent of the working directory |
| `PORT` | `3000` | Next.js listen port; set `WEB_ORIGIN` accordingly when overriding |
| `BETTER_AUTH_SECRET` | Better Auth development secret | Session signing key, at least 32 characters; required in production |
| `BETTER_AUTH_URL` | `WEB_ORIGIN` | Public base URL of the sign-in and MCP OAuth flow (`https://` required except `localhost`/loopback); OIDC callback is `<BETTER_AUTH_URL>/api/auth/callback/oidc` |
| `OIDC_ISSUER` | `http://127.0.0.1:9090/dev-oidc` | OpenID Connect issuer |
| `OIDC_DISCOVERY_URL` | `<OIDC_ISSUER>/.well-known/openid-configuration` | Provider discovery document |
| `OIDC_CLIENT_ID` | `tax-tracker-dev` | OAuth client ID |
| `OIDC_CLIENT_SECRET` | none | OAuth client secret |
| `AUTH_ACCESS_MODE` | `allowlist` | Set to `oidc` to delegate user access to the identity provider's client policy |
| `AUTH_ALLOWED_EMAILS` | empty | Comma-separated verified email addresses allowed to sign in and use MCP in allowlist mode, case-insensitive |
| `MCP_ALLOW_DCR` | `false` | Enable public OAuth dynamic client registration |
| `DATA_KEY` | none | 32-byte AES-256-GCM key (64-char hex or base64) in `api` for Class B data (`profiles.data_enc`) and encrypted receipts |
| `CERT_KEY` | none | 32-byte AES-256-GCM key (64-char hex or base64) reserved for `eric` Class A certificate storage |
| `S3_ENDPOINT` | none | Garage S3 endpoint URL (e.g. `http://garage:3900`) |
| `S3_BUCKET` | `tax-tracker` | Garage bucket for AES-256-GCM encrypted receipts |
| `S3_REGION` | `garage` | Garage S3 region |
| `S3_ACCESS_KEY_ID` | none | Garage S3 access key ID |
| `S3_SECRET_ACCESS_KEY` | none | Garage S3 secret access key |
| `LEGAL_NAME` | none | Operator's full name, required to enable the legal pages |
| `LEGAL_STREET` | none | Street and house number, required |
| `LEGAL_POSTAL_CODE` | none | Postal code, required |
| `LEGAL_CITY` | none | City, required |
| `LEGAL_COUNTRY` | `Deutschland` | Operator's country |
| `LEGAL_EMAIL` | none | Operator's contact email, required |
| `LEGAL_PHONE` | none | Contact phone number in international format, e.g. `+49 251 1234567` |
| `LEGAL_HOSTER` | none | Hosting provider named in the privacy notice |
| `LEGAL_CLOUDFLARE` | `false` | Set to `true` if Cloudflare is used |
| `LEGAL_OIDC_PROVIDER` | none | OpenID Connect provider named in the privacy notice |

The `web` service reads these legal settings at request time. Legal links are hidden when the
settings are unset. After changing any `LEGAL_*` variable, apply the update with `docker compose up -d`.
The built-in `/impressum` and `/datenschutz` pages assume a private, non-commercial natural person
operator with allowlisted accounts; commercial operators, legal entities, public multi-user deployments,
or setups with additional third-party services (e.g. external OIDC providers or reverse proxy logs) must
adapt the legal notices accordingly.

Native SDK configuration remains documented in [packages/eric/README.md](packages/eric/README.md).

## Devcontainer

Use VS Code's **Dev Containers: Reopen in Container**. The container provides Node.js and Bun; then run `bun install`.

## License

Tax-Tracker is licensed under the [GNU Affero General Public License, version 3 or later](LICENSE)
(`AGPL-3.0-or-later`), with an [additional permission for linking to ERiC](LICENSE-EXCEPTION).
Contributions are accepted under the same terms (`AGPL-3.0-or-later` including `LICENSE-EXCEPTION`).
