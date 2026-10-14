# KI Interface

**TL;DR:** Das Modell ist das Interface. Steuerlogik, Daten und Validierung auf dem MCP-Server.

**Die Bausteine**

- **Tool:** eine Funktion mit Name, Beschreibung und JSON-Schema. Das Modell entscheidet, wann es sie aufruft, der Host führt den Call aus.
- **MCP-Server:** dein Backend, das Tools nach dem MCP-Protokoll anbietet. Logik und Daten liegen hier.
- **Connector:** die eingerichtete Verbindung zu deinem MCP-Server in der App (URL, OAuth, an/aus). Technisch nichts Eigenes.
- **Skill:** eine Anleitung (`SKILL.md`) für Workflows über mehrere Tools. Sie liegt auf der Client-Seite und gehört nicht zum Server.
- **Plugin:** bündelt MCP-Server, Skills und Commands in einem Paket.
- **ToolSearch:** der Host lädt Tool-Schemas erst bei Bedarf. Das spart Kontext.

**Übertragen auf ein Steuer-Tool**

- **Tools schneiden:** wenige, klar benannte, zum Beispiel `add_income`, `add_expense`, `list_deductions`, `calculate_tax`, `get_summary`, `export_elster`. Lieber 15 gute als 50 feinkörnige.
- **Rechnen auf dem Server:** Steuerberechnung, Pauschalen und Grenzwerte sind deterministischer Code. Das Modell schätzt nichts und erfasst nur.
- **Know-how in die Beschreibungen:** wann Werbungskosten, wann Sonderausgaben, welche Belege, wann der Nutzer nachgefragt werden muss. Das ist dein Hebel, so wie bei `log_meal`.
- **Strikt validieren:** Ungültiges ablehnen, mit einer Fehlermeldung, die dem Modell sagt, was fehlt. Nichts halb speichern.
- **Idempotenz:** einen `idempotency_key` vorsehen, damit ein Retry keine doppelte Ausgabe anlegt.
- **Herkunft labeln:** pro Wert festhalten, ob er vom Beleg, vom Nutzer oder geschätzt ist, analog zu `food_ref` und `user_stated`.
- **Auth über OAuth:** die User-Identität kommt vom Token, nie aus Tool-Parametern.
- **UI:** eine Zusammenfassung oder Vorschau als MCP-App rendern, mit Text als Fallback.

**Was du nicht kontrollierst**

- Ob das Modell ein Tool aufruft und mit welchen Werten. Deshalb muss der Server alles prüfen.
- Ob es Skills gibt: Das ist je nach Client unterschiedlich. Was zwingend gelten muss, gehört in die Tool-Beschreibungen.
- Kontextgröße und Modellwahl: Die Beschreibungen sollten präzise sein, ohne auszuufern.

**Offene**

- **Rechtsrahmen:** Das Steuerberatungsgesetz begrenzt, wie weit du ohne Zulassung beraten darfst. „Erfassen und Rechnen“ nicht „Beraten“!
- **Datenschutz:** Steuerdaten sind sensibel. Hosting, Verschlüsselung und AVV mit dem Modellanbieter klären.
  - Keine Steuernummer oder unnötige Daten an das Modell
- **Abgabe:** Die eigentliche Einreichung läuft über ELSTER/ERiC. Das bleibt am besten ein eigener, expliziter Schritt mit Bestätigung durch den Nutzer.
