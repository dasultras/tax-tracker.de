# KI Interface

Der MCP-Server bietet steuerliche Fachfunktionen als Tools an. Die [Produktprinzipien](../PRODUCT.md#product-principles)
beschreiben die Rollen von Chat, Server und Nutzer.

**Die Bausteine**

- **Tool:** eine Funktion mit Name, Beschreibung und JSON-Schema. Das Modell entscheidet, wann es sie aufruft, der Host führt den Call aus.
- **MCP-Server:** dein Backend, das Tools nach dem MCP-Protokoll anbietet. Logik und Daten liegen hier.
- **Connector:** die eingerichtete Verbindung zu deinem MCP-Server in der App (URL, OAuth, an/aus). Technisch nichts Eigenes.
- **Skill:** eine Anleitung (`SKILL.md`) für Workflows über mehrere Tools. Sie liegt auf der Client-Seite und gehört nicht zum Server.
- **Plugin:** bündelt MCP-Server, Skills und Commands in einem Paket.
- **ToolSearch:** der Host lädt Tool-Schemas erst bei Bedarf. Das spart Kontext.

**Übertragen auf ein Steuer-Tool**

- **Tools schneiden:** wenige, klar benannte, zum Beispiel `add_income`, `add_expense`, `list_deductions`, `calculate_tax`, `get_summary`, `export_elster`. Lieber 15 gute als 50 feinkörnige.
- **Know-how in die Beschreibungen:** wann Werbungskosten, wann Sonderausgaben, welche Belege, wann der Nutzer nachgefragt werden muss. Das ist dein Hebel, so wie bei `log_meal`.
- **Strikt validieren:** Ungültiges ablehnen, mit einer Fehlermeldung, die dem Modell sagt, was fehlt. Nichts halb speichern.
- **Schreibzugriffe:** Die [Regeln für Einträge](Datenmodell.md#2-sqlite-tabellen-drizzle-in-packagesshared) beschreiben
  Idempotenz und Herkunft. `expected_updated_at` schützt beim Bearbeiten vor Überschreiben konkurrierender Änderungen.
- **Auth über OAuth:** die User-Identität kommt vom Token, nie aus Tool-Parametern.
- **UI:** eine Zusammenfassung oder Vorschau als MCP-App rendern, mit Text als Fallback.

**Was du nicht kontrollierst**

- Ob das Modell ein Tool aufruft und mit welchen Werten. Deshalb muss der Server alles prüfen.
- Ob es Skills gibt: Das ist je nach Client unterschiedlich. Was zwingend gelten muss, gehört in die Tool-Beschreibungen.
- Kontextgröße und Modellwahl: Die Beschreibungen sollten präzise sein, ohne auszuufern.

## Verbinden und Autorisierung

Füge `https://<deine-domain>/mcp` als Custom Connector in
[Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
oder ChatGPT hinzu. Melde dich an und bestätige die angeforderten Berechtigungen.

- **Endpoint:** `<BETTER_AUTH_URL>/mcp` nutzt stateless Streamable HTTP. Requests senden
  `Accept: application/json, text/event-stream`.
- **Ablauf:** Ohne Token antwortet der Server mit `401` und verweist im `WWW-Authenticate`-Header auf die Protected
  Resource Metadata. Der Client folgt der Authorization-Server-Discovery und nutzt Authorization Code mit S256-PKCE. Die
  Anmeldung läuft über `/login`, die Freigabe über `/consent`. Danach geht das Access Token als
  `Authorization: Bearer <token>` mit.
- **Scopes:** `mcp:status` für den Status, `mcp:tax:read` für Klasse-C-Daten, Sätze, Belegmetadaten, Herleitungen und
  `get_entry_schema(kind)`, `mcp:tax:write` für Einträge, Jahresangaben und die ERiC-Validierung, `offline_access` für
  Refresh Tokens. `get_entry_schema(kind)` liefert das flache Einzel-Schema samt Fachregeln und Normen-Links on demand;
  `tax-tracker://guide`, `tax-tracker://reference/{topic}` (`anlage-n`, `anlage-kap`, `anlage-so`,
  `sonderausgaben-vorsorge`, `fristen-verfahren`) und drei geführte MCP-Prompts (`eintrag_erfassen`,
  `kalender_einrichten`, `jahr_pruefen`) ergänzen allgemeine, StBerG-konforme Erfassungshilfen.
- **Clients:** Client ID Metadata Documents (CIMD) sind aktiv. Dynamic Client Registration bleibt aus, solange
  `MCP_ALLOW_DCR=false` gilt; nur ältere Clients brauchen `true`. Jeder Client braucht trotzdem ein freigeschaltetes
  Konto.
- **Grenzen:** Die [Datenklassen](Datenmodell.md#1-datenklassen--sicherheitsgrenzen) legen fest, was MCP sieht.
  Die API prüft jeden `Origin`-Header gegen API- und Web-Adresse.
- **Getestet:** Claude und OpenAI Codex haben sich live über CIMD verbunden. Claude hat Status, Lesen, Schreiben und
  Validierung vor der Scope-Aufteilung getestet. Getrennte Scopes, signierte Consent-Anfragen, Server-`instructions`
  und `tax-tracker://guide` sind von API- und Playwright-Tests abgedeckt. ChatGPT Web wurde noch nicht live geprüft.
- **Tunnel-Test:** `BETTER_AUTH_URL` und `WEB_ORIGIN` auf die Tunnel-Origin setzen und den passenden OIDC-Callback beim
  Provider eintragen.
