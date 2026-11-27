# Tax-Tracker – Idee

## Ziel

- App, die beim Erstellen der deutschen Einkommensteuererklärung hilft
- Belege/Daten werden strukturiert erfasst und für die Steuererklärung aufbereitet
- Hauptschnittstelle ist **nicht** die GUI, sondern ein LLM-Chat (Claude / ChatGPT)
- Feature ist die **direkte ELSTER-Übermittlung** (über ERiC), nicht nur eine
  Übersicht zum Abtippen

## Bedienkonzept

- **Primär:** MCP-Server und Skill, der gegen das Backend spricht
  - Daten erfassen, ergänzen, abfragen, kategorisieren – per Chat
  - LLM übernimmt Zuordnung (z. B. Beleg → Werbungskosten → Anlage N)
- **Öffentlich:** Homepage und Guides als Anlaufstelle und Vertrauensbasis
- **Sekundär:** Web-App als visuelle Kontrolle und Verwaltung
  - Alles ansehen, prüfen, manuell korrigieren
  - Zertifikate direkt über die Web-Oberfläche hochladen und verwalten
    — Zertifikatsdateien und Passwörter werden nicht über den KI-Chat erfasst

## Architektur

| Bereich                   | Wahl                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Package Manager / Runtime | **Bun** – Install, Run, Test; ERiC über `bun:ffi`                                                                         |
| Frontend                  | **Next.js** – Homepage, Guides, CRUD-Oberfläche und Zertifikatsverwaltung                                                 |
| State                     | **Zustand** bei Bedarf für lokalen UI-State                                                                               |
| Backend                   | **Elysia** auf Bun                                                                                                        |
| API                       | **Eden Treaty** (`@elysia/eden`) → End-to-End Typesafety                                                                  |
| ORM                       | **Drizzle ORM**                                                                                                           |
| Datenbank                 | **SQLite** mit persistentem Volume                                                                                        |
| Agent-Schnittstelle       | **MCP-Server** mit offiziellem TypeScript-SDK; gemeinsamer Backend-Service mit der API                                    |
| Auth (App)                | **better-auth** – nur OAuth, E-Mail Magic Link, Passkeys (kein Passwort)                                                  |
| Auth (MCP)                | **better-auth MCP-Plugin** – OAuth-Flow beim Verbinden (Claude/ChatGPT), danach nutzergebundene Access Tokens             |
| Types/Validation          | **Zod** in `packages/shared` – Schemas für Elysia und MCP, Typen per `z.infer`; Schemas bei Bedarf aus Drizzle            |
| Styling                   | **Tailwind CSS** für die Web-Oberfläche                                                                                   |
| Komponenten               | **shadcn/ui**                                                                                                             |
| Storage (Belege)          | **Garage** (S3-kompatibel, self-hosted) – später ggf. Cloudflare R2                                                       |
| Deployment                | **Docker Compose** (self-hosted), API unter `/api/v1`, MCP unter `/mcp`; zum Start eine Backend-Instanz mit SQLite-Volume |
| Proxy/TLS                 | **Cloudflare Tunnel** (`cloudflared`) – Proxy + Zertifikate                                                               |
| Quality                   | **oxlint** + **oxfmt**                                                                                                    |
| Tests                     | Unit-Tests (Bun Test) + **Playwright** E2E mit lokalem OAuth-Provider-Wrapper                                             |
| CI                        | GitHub Actions, siehe [CI/CD](#cicd)                                                                                      |

## CI/CD

Stufen laufen nacheinander, jede muss grün sein, bevor die nächste startet:

1. **Syntax/Quality** – oxlint, oxfmt --check, `tsc --noEmit`
2. **Unit-Tests** – Bun Test
3. **E2E-Tests** – Playwright gegen lokal hochgefahrenen Stack (Elysia-Backend + Next.js), OAuth über lokalen Provider-Wrapper (kein echter Google/GitHub-Login in CI)
4. **Build** – Next.js-Web-Build und Docker-Images für Backend und ERiC

## Grober Datenfluss

```mermaid
flowchart LR
  web["Next.js: Homepage, Guides, Web-App"] -->|Eden Treaty| api["Elysia API"]
  llm["LLM: Claude / ChatGPT"] --> mcp["MCP-Server"]
  api --> domain["Gemeinsame Fachlogik"]
  mcp --> domain
  domain --> drizzle["Drizzle"] --> db["SQLite"]
  domain --> eric["ERiC-Service: Bun / FFI"]
```

- Web-App spricht über Eden Treaty mit der Elysia-API
- API-Routen und MCP-Tools rufen dieselben Fachfunktionen im Backend direkt auf
- Berechtigungen und Geschäftsregeln werden in diesen gemeinsamen Fachfunktionen geprüft
- ERiC läuft wegen blockierender FFI-Aufrufe in einem eigenen Prozess

## Stand

- Bun-Workspace mit `apps/web` (Next.js), `apps/api` (Elysia + MCP), `apps/eric`
  (separater Prozess mit serieller Queue) und `packages/shared` (Zod, Drizzle/SQLite,
  AES-256-GCM `seal()`/`open()`, `berechne()` & `buildEst()`)
- Durchstich für ESt 1 A + Anlage N (VZ 2022–2025) steht: verschlüsseltes Steuerprofil
  (Klasse B unter `/app/profil`), Veranlagungsjahre & Anlage-N-Fakten (`/app`,
  `/app/belege`), deterministische Berechnung inkl. mehrjähriger AfA, ERiC-XML-Erzeugung
  mit `trace`, Live-Plausibilitätsprüfung mit Klasse-B-Schwärzung und RAM-basierte
  PDF-Vorschau unter `/app/erklaerung`
- Web-App-Login per OIDC über better-auth mit verifizierter E-Mail-Allowlist; `/app` und
  `/api/v1/*` (außer Health) verlangen eine Web-Session
- `/mcp` nutzt SDK v2 und OAuth 2.1 mit PKCE (`mcp:status`, `mcp:tax:read` und `mcp:tax:write` inkl. `403 insufficient_scope`). Über
  `/mcp` stehen die Klasse-C-Steuer-Tools bereit (Status mit Herleitung, Jahreswerte, Beleg-Metadaten,
  Eintrag-CRUD mit `idempotency_key`/`herkunft`/`expected_updated_at`, Klasse-C-Jahresangaben, ELSTER-Prüfung) sowie
  Server-`instructions` und die Resource `tax-tracker://guide`; ein automatischer Klasse-B-Leak-Test prüft jedes
  registrierte Tool. Nach `/login` prüfst du den Client und seine serverseitig signaturgeprüften Berechtigungen unter
  `/consent`. CIMD ist standardmäßig aktiv. `MCP_ALLOW_DCR=false` hält den öffentlichen Registrierungsendpunkt
  deaktiviert. `MCP_ALLOW_DCR=true` ist ein Opt-in für ältere Clients, die DCR voraussetzen. Über einen öffentlichen
  HTTPS-Tunnel haben sich Claude und OpenAI Codex per CIMD mit S256 PKCE verbunden. Claude hat Status, Lesen,
  Schreiben und Validierung erfolgreich getestet. Der Live-Test lief vor der Scope-Aufteilung. API- und
  Playwright-Tests decken die getrennten Scopes, die Consent-Signaturprüfung, `instructions` und
  `tax-tracker://guide` ab. Für die ChatGPT Web Custom App gab es keinen separaten Live-Nachtest.
- Verschlüsselter Belegspeicher in self-hosted Garage-S3 via `Bun.S3Client` mit
  `sha256`-Deduplizierung, `seal()`/`open()` (AAD `documents:<user_id>`),
  serverseitig entschlüsseltem Download über `/api/v1/documents/:id/content` (Web-Session only) und
  Belegverknüpfung in `/app/belege`
- Quality-Gates und SDK-unabhängige Unit-Tests laufen vor dem Build in CI,
  Playwright-E2E gegen `mock-oauth2-server`, `garage` (und `e2e/mock-eric.ts`) sowie
  der Docker-Build in eigenen Jobs; `compose.yml` startet `web`, `api`, `garage` und
  den isolierten `eric`-Container
- `packages/eric` & `apps/eric` — ERiC 44.3.6.0 per `bun:ffi` angebunden, validiert
  `ESt_2022`–`ESt_2025` feldgenau und erzeugt Vorschau-PDFs komplett im RAM. Details:
  [ERiC-Dokumentation](docs/Elster/ERiC.md)
- M4 (#22–#23): Vorschau und ERiC-Prüfung für ESt 1 A sowie Anlagen N, KAP, SO, SA, VOR, Sonstiges und Mob
  (VZ 2022–2025). Unterjährige Religionswechsel folgen der NRW-Monatsregel. Jahresübersicht und MCP zeigen die aus
  erfassten Angaben abgeleitete Veranlagungsart mit Gründen und regulärer Frist.

## Offene Punkte

- Zertifikats-Upload und ELSTER-Übermittlung (M5, #25) — blockiert bis zur eigenen Hersteller-ID (`99999` taugt nur lokal)
- VaSt-Belegabruf prüfen — spart dem Nutzer das Abtippen von Lohnsteuer-
  bescheinigung und Vorsorgeaufwendungen
