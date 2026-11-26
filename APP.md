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
  (separater Prozess) und `packages/shared` (Zod, Drizzle/SQLite)
- HTTP- und MCP-Healthcheck nutzen dieselbe Backend-Funktion; Steuerdaten sind
  noch nicht angebunden
- Web-App-Login per OIDC über better-auth mit E-Mail-Allowlist; `/app` und
  `/api/v1/*` (außer Health) verlangen eine Session
- `/mcp` nutzt SDK v2 und OAuth 2.1 mit PKCE. Nach `/login` prüfst du den Client
  und seine Berechtigungen unter `/consent`. Das Access Token gilt für die
  veröffentlichte MCP-Ressource, solange das Konto auf der Allowlist steht.
  CIMD ist standardmäßig aktiv. `MCP_ALLOW_DCR=true` öffnet die Client-Registrierung
  für ältere Connectoren. Der Live-Test mit Claude und ChatGPT über einen öffentlichen
  HTTPS-Tunnel steht noch aus.
- Quality-Gates und SDK-unabhängige Unit-Tests laufen vor dem Build in CI,
  Playwright-E2E gegen `mock-oauth2-server` und der Docker-Build in eigenen Jobs;
  `compose.yml` startet `web`, `api` und den isolierten `eric`-Container
- `packages/eric` — ERiC per `bun:ffi` angebunden, validiert ESt-Datensätze
  feldgenau. Details und Messwerte: [ERiC-Dokumentation](docs/Elster/ERiC.md)

## Offene Punkte

- Datenmodell: Belege, Kategorien, Veranlagungszeitraum, Anlagen (N, KAP, SO, G, EÜR)
  — Anker sind die ERiC-Feldkennungen (`E0102102`) aus der Plausibilitätsprüfung
  — liegt als Drizzle-Schema in `packages/shared`, siehe [Architektur](#architektur)
- Native Operationen in `apps/eric` anbinden, eigener Container mit serialisierter Queue
  (ERiC blockiert den Event-Loop, nur eine Instanz je Prozess)
  — läuft im selben Docker-Compose-Stack, Debian-slim wegen glibc, x86_64 fürs Linux-Jar
- Eigene Hersteller-ID beantragen; `99999` trägt nur bis zum Testbetrieb
- VaSt-Belegabruf prüfen — spart dem Nutzer das Abtippen von Lohnsteuer-
  bescheinigung und Vorsorgeaufwendungen
