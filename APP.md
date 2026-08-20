# Tax-Tracker – Idee

## Ziel

- App, die beim Erstellen der deutschen Einkommensteuererklärung hilft
- Belege/Daten werden strukturiert erfasst und für die Steuererklärung aufbereitet
- Hauptschnittstelle ist **nicht** die GUI, sondern ein LLM-Chat (Claude / ChatGPT)
- Hauptfeature ist die **direkte ELSTER-Übermittlung** (über ERiC), nicht nur eine
  Übersicht zum Abtippen — die strukturierte Schnittstelle ist so einfach gehalten,
  dass optional auch das KI-Tool des Vertrauens die Erklärung direkt einreichen kann

## Bedienkonzept

- **Primär:** MCP-Server bzw. Skill, der gegen das Backend spricht
  - Daten erfassen, ergänzen, abfragen, kategorisieren – per Chat
  - LLM übernimmt Zuordnung (z. B. Beleg → Werbungskosten → Anlage N)
- **Sekundär:** App als visuelle Kontrolle
  - Alles ansehen, prüfen, manuell korrigieren
  - Kein Zwang, die App zu benutzen – aber alles ist dort sichtbar

## Architektur

Leichtgewichtig, modern, ein Sprach-Stack (TypeScript) über alles.

| Bereich             | Wahl                                              |
| ------------------- | ------------------------------------------------- |
| Package Manager     | **bun** (läuft auch mit Expo)                     |
| Frontend            | **Expo** (iOS, Android, Web aus einer Codebasis)  |
| State               | **Zustand**                                       |
| Backend             | **Hono**                                          |
| API                 | **Hono RPC** → End-to-End Typesafety Front ↔ Back |
| DB                  | **Drizzle ORM**                                   |
| Agent-Schnittstelle | **MCP-Server** (eigener Layer auf dem Backend)    |
| Auth (App)          | **better-auth** – nur OAuth, E-Mail Magic Link, Passkeys (kein Passwort) |
| Auth (MCP)          | **better-auth MCP-Plugin** – OAuth-Flow beim Verbinden (Claude/ChatGPT), danach App-Token pro Nutzer |
| Types/Validation    | **packages/shared** – Drizzle-Models als SSoT, Zod-Schemas via `drizzle-zod` abgeleitet, Types aus Zod inferiert |
| Styling             | **NativeWind v4** (Tailwind für RN/Web, className-API) |
| Komponenten         | **[React Native Reusables](https://reactnativereusables.com/docs)** (shadcn/ui-Port für RN, NativeWind + CVA, per CLI kopiert) |
| Storage (Belege)    | **Garage** (S3-kompatibel, self-hosted) – später ggf. Cloudflare R2 |
| Deployment          | **Docker Compose** (self-hosted), Backend unter `/api/v1` (Dev+Prod), Services skalierbar via `docker compose --scale` |
| Proxy/TLS           | **Cloudflare Tunnel** (`cloudflared`) – Proxy + Zertifikate |
| Quality             | **oxlint** + **prettier**                         |
| Tests               | Unit-Tests (Bun Test) + **Playwright** E2E mit lokalem OAuth-Provider-Wrapper |
| CI                  | GitHub Actions, siehe [CI/CD](#cicd)               |

### Warum

- Hono RPC: Typen kommen direkt aus dem Backend, kein Codegen, kein OpenAPI-Zwischenschritt
- Expo: eine App für alle drei Plattformen
- Drizzle: schlank, SQL-nah, typsicher
- Zustand: minimaler State ohne Boilerplate
- bun: ein Tool für Install, Run, Test
- better-auth: deckt OAuth/Magic Link/Passkeys nativ ab, kein eigener Passwort-Flow nötig, spielt gut mit Hono/Drizzle
- better-auth MCP-Plugin: aktueller Best-Practice-Ansatz für MCP-Auth (OAuth 2.1 nach MCP-Spec) – Nutzer macht beim Verbinden in Claude/ChatGPT einmalig einen OAuth-Flow auf, der MCP-Client bekommt danach ein App-Token; kein separater Auth-Stack neben better-auth nötig
- packages/shared: Drizzle-Schema ist Single Source of Truth, `drizzle-zod` leitet Zod-Schemas ab, Types kommen aus den Zod-Schemas – ein Ort für Datenmodell-Änderungen, kein Drift zwischen DB/Validation/Types
- NativeWind v4 (nicht v5-Preview): v5 ist CSS-first (Tailwind v4 + `react-native-css`) und verlangt manuelles CSS-Element-Wrapping pro Komponente – aktuelle Component-Libraries (RNR, gluestack) sind darauf noch nicht ausgelegt. v4 ist stabil und breit unterstützt
- React Native Reusables: Komponenten werden per CLI ins Repo kopiert statt als Package installiert – passt zum "eigener Code statt Blackbox"-Ansatz des restlichen Stacks, volle Kontrolle über Anpassungen
- oxlint: sehr schnell (Rust), deckt die meisten ESLint-Regeln ab; prettier bleibt für Formatierung zuständig
- Playwright + lokaler OAuth-Wrapper: E2E-Login-Flows testen, ohne echte OAuth-Provider (Google etc.) in der CI zu brauchen
- Garage: S3-kompatibel und self-hosted für den Start, gleiche API wie R2/S3 → Umzug zu Cloudflare R2 später ohne Code-Änderung
- Docker Compose: einfachster Self-Hosted-Einstieg; Services sind zustandslos über HTTP, dadurch horizontal via `docker compose --scale` skalierbar ohne Architekturwechsel
- Cloudflare Tunnel: Proxy + Zertifikate aus einer Hand, kein offener Port nötig; Datei-Upload dadurch schon auf Transport-/Edge-Ebene abgesichert

## CI/CD

Stufen laufen nacheinander, jede muss grün sein, bevor die nächste startet:

1. **Syntax/Quality** – oxlint, prettier --check, `tsc --noEmit`
2. **Unit-Tests** – Bun Test
3. **E2E-Tests** – Playwright gegen lokal hochgefahrenen Stack (Hono-Backend + Expo-Web), OAuth über lokalen Provider-Wrapper (kein echter Google/GitHub-Login in CI)
4. **Build** – erstmal nur lokal (Web-Build, ggf. Docker-Image fürs Backend)
   - Falls im **Expo-Cloud-Build-Budget** (EAS Build) noch Kontingent frei ist: zusätzlich EAS Build für iOS/Android anstoßen, sonst überspringen

- Start: GitHub Actions, alles selbst gehostet/lokal ausführbar (kein Vendor-Lock-in bei den ersten 3 Stufen)
- EAS Build ist optional und nur ein Zusatz, kein Blocker für den Rest der Pipeline

## Grober Datenfluss

```
LLM (Claude/ChatGPT)
   └─ MCP-Server ──┐
                   ├─► Hono API (RPC) ──► Drizzle ──► DB
   Expo App ───────┘
```

- MCP und App reden gegen dieselbe API
- Backend ist Single Source of Truth, keine Logik doppelt

## Stand

- `packages/eric` — ERiC per `bun:ffi` angebunden, validiert ESt-Datensätze
  feldgenau. Details und Messwerte: [docs/ELSTER.md](docs/ELSTER.md)

## Offene Punkte

- Datenmodell: Belege, Kategorien, Veranlagungszeitraum, Anlagen (N, KAP, SO, G, EÜR)
  — Anker sind die ERiC-Feldkennungen (`E0102102`) aus der Plausibilitätsprüfung
  — liegt als Drizzle-Schema in `packages/shared`, siehe [Architektur](#architektur)
- `services/eric` als eigener Container mit serialisierter Queue
  (ERiC blockiert den Event-Loop, nur eine Instanz je Prozess)
  — läuft im selben Docker-Compose-Stack, Debian-slim wegen glibc, x86_64 fürs Linux-Jar
- Eigene Hersteller-ID beantragen; `99999` trägt nur bis zum Testbetrieb
- VaSt-Belegabruf prüfen — spart dem Nutzer das Abtippen von Lohnsteuer-
  bescheinigung und Vorsorgeaufwendungen
