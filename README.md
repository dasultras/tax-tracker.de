<p align="center">
  <img src="apps/web/src/app/icon.svg" alt="" width="88" height="88">
</p>

<h1 align="center">Tax-Tracker</h1>

<p align="center">
  <strong>Prepare your German tax return in chat.</strong><br>
  Your assistant asks the questions. Tax-Tracker runs the calculations.
</p>

<p align="center">
  <a href="https://github.com/dasultras/tax-tracker.de/actions/workflows/ci.yml"><img src="https://github.com/dasultras/tax-tracker.de/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/dasultras/tax-tracker.de/actions/workflows/release.yml"><img src="https://github.com/dasultras/tax-tracker.de/actions/workflows/release.yml/badge.svg" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-6B143C" alt="License: AGPL-3.0-or-later"></a>
  <a href="https://github.com/dasultras/tax-tracker.de/pkgs/container/tax-tracker.de"><img src="https://img.shields.io/badge/ghcr.io-image-6B143C?logo=docker&logoColor=white" alt="Container image"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Bun-1.5-220B1E?logo=bun&logoColor=white" alt="Bun">
  <img src="https://img.shields.io/badge/TypeScript-6-220B1E?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Next.js-16-220B1E?logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-220B1E?logo=tailwindcss&logoColor=white" alt="Tailwind CSS">
  <img src="https://img.shields.io/badge/Elysia-1.4-220B1E" alt="Elysia">
  <img src="https://img.shields.io/badge/Drizzle-SQLite-220B1E?logo=drizzle&logoColor=white" alt="Drizzle and SQLite">
  <img src="https://img.shields.io/badge/MCP-Streamable_HTTP-220B1E?logo=modelcontextprotocol&logoColor=white" alt="Model Context Protocol">
  <img src="https://img.shields.io/badge/ELSTER-ERiC_44.3.6.0-220B1E" alt="ERiC 44.3.6.0">
</p>

<p align="center">
  <img src="docs/screenshots/overview.png" alt="Tax year overview" width="880">
</p>

## Features

- **AI first:** an OAuth-protected MCP server for Claude and ChatGPT. The model captures, the server computes.
- **Deterministic tax logic:** allowances, flat rates and limits for tax years 2022–2025 in code: ESt 1 A and Anlagen N,
  KAP, SO, SA, VOR, Sonstiges and Mobilitätsprämie.
- **ELSTER validation and submission:** official plausibility checks, PDF preview and submission with your ELSTER
  certificate through ERiC 44.3.6.0. Sending requires your own ELSTER manufacturer ID (`ERIC_HERSTELLER_ID`).
- **ELSTER prefill:** use “Vorausgefüllte Steuererklärung (Abruf von Bescheinigungen)” to compare certificates from
  employers, health insurers and authorities with your entries and import only the values you select.
- **Data classes:** certificates and PINs never reach the model. Profile data and receipts are encrypted with
  AES-256-GCM.
- **Self-hosted:** one Docker Compose stack with SQLite and encrypted receipt files. Sign in with a configured Better Auth
  provider, your own OpenID Connect provider or a passkey. S3 storage is optional.

## Self-hosting

Run the web app and MCP server with Docker Compose and the sign-in providers you configure. The release image contains
the web app, API, ERiC service, and ELSTER runtime libraries.
The [self-hosting guide](docs/Self-Hosting.md) covers setup, configuration, updates and backups (German).

## Development

`bun run dev` starts the local stack with a test identity provider. `bun run verify` runs `bun check`, `bun lint`,
and the Bun formatter. See the
[developer setup](CONTRIBUTING.md) for prerequisites, test accounts and commands (German).

## Architecture

```mermaid
flowchart LR
  llm["AI Client"] -->|"MCP + OAuth"| web
  browser["Browser"] --> web["apps/web<br/>Next.js"]
  web -->|"Eden Treaty<br/>/api, /mcp proxy"| api["apps/api<br/>Elysia, MCP, Better Auth"]
  api --> db[("SQLite<br/>Drizzle")]
  api --> files[("Filesystem or S3<br/>encrypted receipts")]
  api --> eric["apps/eric<br/>ERiC via bun:ffi"]
```

The HTTP API and MCP call the same backend services. [`packages/shared`](packages/shared) holds the Zod contracts,
environment validation, Drizzle schema and tax rules. The isolated ERiC service serializes native calls through
[`packages/eric`](packages/eric/README.md).

See the [documentation index](docs/README.md) for the data model, MCP and ELSTER notes.

## License

[AGPL-3.0-or-later](LICENSE) with an [additional permission for linking to ERiC](LICENSE-EXCEPTION).
