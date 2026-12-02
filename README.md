<p align="center">
  <img src="apps/web/src/app/icon.svg" alt="" width="88" height="88">
</p>

<h1 align="center">Tax-Tracker</h1>

<p align="center">
  <strong>Your German income tax return, built in chat.</strong><br>
  Tell Claude or ChatGPT about your year. Tax-Tracker sorts, computes and validates it with ELSTER.
</p>

<p align="center">
  <a href="https://github.com/dasultras/tax-tracker.de/actions/workflows/ci.yml"><img src="https://github.com/dasultras/tax-tracker.de/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/dasultras/tax-tracker.de/actions/workflows/release.yml"><img src="https://github.com/dasultras/tax-tracker.de/actions/workflows/release.yml/badge.svg" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-6B143C" alt="License: AGPL-3.0-or-later"></a>
  <a href="https://github.com/dasultras/tax-tracker.de/pkgs/container/tax-tracker.de"><img src="https://img.shields.io/badge/ghcr.io-image-6B143C?logo=docker&logoColor=white" alt="Container image"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Bun-1.4-220B1E?logo=bun&logoColor=white" alt="Bun">
  <img src="https://img.shields.io/badge/TypeScript-6-220B1E?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Next.js-16-220B1E?logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/React-19-220B1E?logo=react&logoColor=white" alt="React">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-220B1E?logo=tailwindcss&logoColor=white" alt="Tailwind CSS">
  <img src="https://img.shields.io/badge/Elysia-1.4-220B1E" alt="Elysia">
  <img src="https://img.shields.io/badge/Drizzle-SQLite-220B1E?logo=drizzle&logoColor=white" alt="Drizzle and SQLite">
  <img src="https://img.shields.io/badge/MCP-Streamable_HTTP-220B1E?logo=modelcontextprotocol&logoColor=white" alt="Model Context Protocol">
  <img src="https://img.shields.io/badge/ELSTER-ERiC_44.3.6.0-220B1E" alt="ERiC 44.3.6.0">
</p>

<p align="center">
  <img src="docs/screenshots/erklaerung.png" alt="Declaration view with Anlage N, income-related expenses and ELSTER check" width="880">
</p>

## Features

- **Chat first:** an OAuth-protected MCP server for Claude and ChatGPT. The model captures, the server computes.
- **Deterministic tax logic:** allowances, flat rates and limits for tax years 2022–2025 in code: ESt 1 A and Anlagen N,
  KAP, SO, SA, VOR, Sonstiges and Mobilitätsprämie.
- **ELSTER validation:** official plausibility checks and PDF preview through ERiC 44.3.6.0. Certificate upload and
  direct submission follow with M5.
- **Data classes:** certificates and PINs never reach the model. Profile data and receipts are encrypted with
  AES-256-GCM.
- **Self-hosted:** one Docker Compose stack with SQLite, Garage S3 and OpenID Connect sign-in.

| Overview | Receipts |
| --- | --- |
| ![Tax year overview](docs/screenshots/uebersicht.png) | ![Receipt list](docs/screenshots/belege.png) |

## Self-hosting

```sh
git clone https://github.com/dasultras/tax-tracker.de.git && cd tax-tracker.de
bun run eric:extract   # ERiC SDK from the ELSTER developer portal
bun run init-env       # .env with generated secrets
docker compose up -d
```

OIDC client, reverse proxy, MCP connectors, updates, backups and all variables:
[docs/Self-Hosting.md](docs/Self-Hosting.md) (German).

## Development

```sh
bun install
bun run dev   # Dev-OIDC and Garage via Docker, then web, API and ERiC
```

Sign in at `http://localhost:3000/login` as **Alice**. Commands, services and conventions:
[CONTRIBUTING.md](CONTRIBUTING.md) (German).

## Architecture

```mermaid
flowchart LR
  llm["Claude / ChatGPT"] -->|"MCP + OAuth"| web
  browser["Browser"] --> web["apps/web<br/>Next.js"]
  web -->|"Eden Treaty<br/>/api, /mcp proxy"| api["apps/api<br/>Elysia, MCP, Better Auth"]
  api --> db[("SQLite<br/>Drizzle")]
  api --> s3[("Garage S3<br/>encrypted receipts")]
  api --> eric["apps/eric<br/>ERiC via bun:ffi"]
```

| Path | Content |
| --- | --- |
| `apps/web` | Next.js web app and project homepage |
| `apps/api` | HTTP API and MCP on shared backend services |
| `apps/eric` | Isolated, serialized ERiC service |
| `packages/shared` | Zod contracts, env validation, Drizzle schema, tax rules |
| `packages/eric` | `bun:ffi` wrapper around ERiC ([README](packages/eric/README.md)) |
| `docs` | Data model, MCP design, ELSTER notes ([index](docs/README.md), German) |

## License

[AGPL-3.0-or-later](LICENSE) with an [additional permission for linking to ERiC](LICENSE-EXCEPTION).
