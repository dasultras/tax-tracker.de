---
status: accepted
date: 2026-12-03
---

# Web und MCP teilen ein Backend

## Kontext

Nutzer erfassen Daten in der Web-App und im Chat über MCP ([KI Interface](../KI%20Interface.md)). Beide Wege müssen dieselben Regeln durchsetzen.

## Optionen

- MCP unter `/mcp` im API-Prozess, auf denselben Services wie die HTTP-API
- Eigener MCP-Server, der die HTTP-API aufruft

## Entscheidung

Gewählt: MCP im API-Prozess, weil Validierung, Idempotenz und Datenklassen dann nur einmal umgesetzt sind.

### Konsequenzen

- Gut: MCP läuft als stateless Streamable HTTP. Die Identität kommt aus dem OAuth-Token (Better Auth, Authorization Code mit PKCE), nie aus Tool-Parametern.
- Gut: Der Login läuft über einen externen OIDC-Provider. Tax-Tracker speichert keine Passwörter.
- Schlecht: Der Tool-Katalog ist ein öffentlicher Vertrag. Der Snapshot in `apps/api/src/__snapshots__/mcp.test.ts.snap` macht Änderungen sichtbar. Ein Tool oder Feld zu entfernen oder einzuschränken ist ein Breaking Change.
