# Mitmachen

## Voraussetzungen

- Bun ≥ 1.4.2 (Version in `package.json`)
- Node.js ≥ 22 für Next.js und Tools; CI und Devcontainer nutzen Node.js 24
- Docker für Dev-OIDC, den S3-Testserver und die E2E-Tests
- Optional: das ERiC-SDK, nur für native Integrationstests

Alternativ stellt der Devcontainer (**Dev Containers: Reopen in Container**) Node.js, Bun und Docker bereit.

## Starten

```sh
bun install
bun run dev
```

`bun run dev` startet Dev-OIDC aus `compose.dev.yml` und danach alle Apps. Anmelden kannst du dich auf
`http://localhost:3000/login` als **Alice** (freigeschaltet); **Mallory** wird abgelehnt. Beim Beenden (Ctrl+C oder
`SIGTERM`) entfernt das Skript den Container. Datenbank und Belege liegen in `data/`; für einen frischen Stand löschst
du das Verzeichnis.

| Dienst   | Adresse                               | Inhalt                                                                                        |
| -------- | ------------------------------------- | --------------------------------------------------------------------------------------------- |
| Web      | `http://localhost:3000`               | Homepage, `/login`, `/consent`, Web-App unter `/app`                                          |
| API      | `http://localhost:3001/api/v1/health` | Versionierte HTTP-API, Better Auth unter `/api/auth/*`                                        |
| MCP      | `http://localhost:3000/mcp`           | OAuth-geschützt, siehe [KI Interface](docs/KI%20Interface.md#verbinden-und-autorisierung)     |
| ERiC     | `http://localhost:3002/health`        | Interner, serialisierter ERiC-Dienst                                                          |
| Dev-OIDC | `http://127.0.0.1:9090/dev-oidc`      | [mock-oauth2-server](https://github.com/navikt/mock-oauth2-server), Port über `DEV_OIDC_PORT` |

API und ERiC lauschen nur auf Loopback. Ohne `.env` gelten Dev-Defaults. Eine `.env` im Repo-Root überschreibt sie,
deshalb gehört keine Produktions-`.env` in den Dev-Checkout. `bun run dev:apps` startet nur die Apps, wenn du OIDC selbst
bereitstellst.

`bun run dev --lan` macht die Apps zusätzlich über die erste externe IPv4-Adresse erreichbar, inklusive Anmeldung.
Dev-OIDC lauscht dann nur auf dieser Adresse, auch für `localhost`. In Devcontainern oder per SSH-Tunnel muss der
Browser sie also erreichen können.

## Befehle

| Befehl                | Zweck                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| `bun run check`       | TypeScript, Oxlint ohne Warnungen, Oxfmt                                          |
| `bun run fix`         | Lint- und Format-Fixes                                                            |
| `bun run test`        | Unit-Tests ohne ERiC-SDK                                                          |
| `bun run test:e2e`    | Playwright-E2E in Chromium; braucht `oidc` aus `compose.dev.yml`                  |
| `bun run build`       | Produktions-Builds von API, ERiC-Dienst und Next.js                               |
| `bun run db:generate` | Migrationen nach Änderungen am Drizzle-Schema erzeugen                            |
| `bun run db:migrate`  | Migrationen anwenden; die API macht das auch beim Start                           |
| `bun run test:native` | Native ERiC-Integrationstests nach dem [SDK-Setup](packages/eric/README.md#setup) |

### S3-Speicher testen

Ohne S3 läuft der Belegspeicher-Test nur gegen das Dateisystem. Für S3 startest du
[VersityGW](https://github.com/versity/versitygw) mit den Dev-Zugangsdaten aus [`dev/s3.env`](dev/s3.env):

```sh
docker compose -f compose.dev.yml up -d --wait s3
TEST_S3=1 bun run test
TEST_S3=1 bun run test:e2e
```

Die CI führt beides aus. `docker compose -f compose.dev.yml rm -sf s3` stoppt den Server, die Daten liegen nur im RAM.

### Docker-Image lokal bauen

Zum lokalen Image-Build braucht es das entpackte Linux-x86_64-SDK. Setze `SDK_DIR` auf das Verzeichnis mit `lib/` und
`lizenz.pdf`. Das [SDK-Setup](packages/eric/README.md#setup) beschreibt Download und Extraktion.

```sh
docker buildx build --platform linux/amd64 --build-context "eric-sdk=$SDK_DIR" \
  --load --tag ghcr.io/dasultras/tax-tracker.de:latest .
docker compose -f compose.dev.yml up -d --wait oidc
docker compose -f compose.yml -f compose.dev.yml up -d --pull never web api eric
```

## Regeln

- [AGENTS.md](AGENTS.md) gilt für Menschen und Agents.
- Vor dem Push: `bun run check` und `bun run test`; `build` läuft in der CI.
- Commits und PR-Titel folgen [Conventional Commits](https://www.conventionalcommits.org/); release-please erzeugt daraus Releases
  und Changelog.
- CI prüft `check`, `test`, `build`, die Docker-Build-Stages, Compose, die E2E-Tests und den PR-Titel.
  Der [Release-Workflow](docs/Elster/ERiC.md#gemeinsames-release-image) testet alle drei Dienste mit dem gemeinsamen Image
  und führt die nativen ERiC-Tests aus.
- Datenklassen aus [docs/Datenmodell.md](docs/Datenmodell.md) beachten: Klasse A und rohe Klasse-B-Werte erreichen nie
  das MCP.

## Lizenz

Beiträge stehen unter denselben Bedingungen wie das Projekt: `AGPL-3.0-or-later` inklusive
[LICENSE-EXCEPTION](LICENSE-EXCEPTION).
