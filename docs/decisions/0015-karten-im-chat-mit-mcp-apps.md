---
status: accepted
date: 2026-12-25
---

# Karten im Chat verwenden MCP Apps

## Kontext

Wer im Chat Einträge erfasst, soll sie dort prüfen und ändern können. Der Host sieht alle Daten der Karte, auch wenn er sie dem Modell vorenthält. Es gelten die [Datenklassen aus ADR 0002](0002-datenklassen-trennen-steuerdaten.md).

## Optionen

- Die vorhandenen Tools über [MCP Apps](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) mit Karten ergänzen
- Im Chat nur Text ausgeben und für Änderungen in die Web-App wechseln

## Entscheidung

Wir verwenden MCP Apps, weil Karten dieselben Tools und Zugriffsrechte wie der Chat nutzen können. Die Karte darf nur Daten enthalten, die auch MCP sehen darf. Zertifikate, PIN und persönliche Angaben bleiben auf geschützten Seiten der Web-App.

### Konsequenzen

- Hosts ohne MCP Apps erhalten weiterhin die Textantwort. Der Host kann das HTML unter einer inhaltsabhängigen URI ohne Nutzerdaten zwischenspeichern.
- Für die Karte berechnet der Server die Tage nur mit bundesweiten Feiertagen. Regionale Feiertage würden das Bundesland verraten. Die Jahressumme kann deshalb von den sichtbaren Tagen abweichen.
- Änderungen aus der Karte setzen voraus, dass der Host Tool-Aufrufe unterstützt. Die API prüft bei jedem Aufruf die Berechtigung und die Jahressperre.
