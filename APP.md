# Tax-Tracker – Idee

## Ziel

- App, die beim Erstellen der deutschen Einkommensteuererklärung hilft
- Belege/Daten werden strukturiert erfasst und für die Steuererklärung aufbereitet
- Hauptschnittstelle ist **nicht** die GUI, sondern ein LLM-Chat (Claude / ChatGPT)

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

### Warum

- Hono RPC: Typen kommen direkt aus dem Backend, kein Codegen, kein OpenAPI-Zwischenschritt
- Expo: eine App für alle drei Plattformen
- Drizzle: schlank, SQL-nah, typsicher
- Zustand: minimaler State ohne Boilerplate
- bun: ein Tool für Install, Run, Test

## Grober Datenfluss

```
LLM (Claude/ChatGPT)
   └─ MCP-Server ──┐
                   ├─► Hono API (RPC) ──► Drizzle ──► DB
   Expo App ───────┘
```

- MCP und App reden gegen dieselbe API
- Backend ist Single Source of Truth, keine Logik doppelt

## Offene Punkte

- Auth: wie authentifiziert sich der MCP-Server (Token pro Nutzer?)
- Datenmodell: Belege, Kategorien, Veranlagungszeitraum, Anlagen (N, KAP, SO, …)
- Export: ELSTER-Anbindung vs. erstmal nur strukturierte Übersicht zum Abtippen
  (`docs/Elster/` enthält bereits die Schnittstellenbeschreibungen)
- Hosting / Deployment
- Belegablage: Dateien (Foto/PDF) – wo und wie
