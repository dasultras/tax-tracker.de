---
status: accepted
date: 2026-12-03
---

# Ein typisierter Vertrag von der Datenbank bis zur UI

## Kontext

API, MCP, Web und ERiC-Service teilen Datenstrukturen. Abweichungen sollen beim Typecheck auffallen, nicht zur Laufzeit.

## Optionen

- Zod-Verträge, Env-Validierung und Drizzle-Schema in `packages/shared`, Web per Eden Treaty gegen den Elysia-Typ `App` typisiert
- OpenAPI-Spezifikation mit generiertem Client

## Entscheidung

Gewählt: `packages/shared` mit Eden Treaty, weil die Typen direkt aus dem Code kommen und kein Generierungsschritt nötig ist.

### Konsequenzen

- Gut: Eine Schemaänderung bricht alle betroffenen Aufrufer im Typecheck.
- Gut: Externe Eingaben werden an der Grenze per Zod validiert, danach gelten die Typen.
- Schlecht: Web und API hängen an Elysia und TypeScript. Ein Client in einer anderen Sprache bekommt keinen generierten Vertrag.
