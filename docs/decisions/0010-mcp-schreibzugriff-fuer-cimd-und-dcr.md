---
status: accepted
date: 2026-12-19
---

# CIMD- und DCR-Clients dürfen nach Freigabe über MCP schreiben

## Kontext

Auch Clients, die nur DCR unterstützen, sollen Steuerdaten im Chat erfassen und korrigieren können. DCR-Clients wählen ihren Namen selbst. Bei CIMD stammen die Metadaten von der HTTPS-Adresse der Client-ID.

## Optionen

- Schreibzugriff bei beiden Registrierungswegen nach ausdrücklicher Freigabe erlauben.
- Nur CIMD-Clients schreiben lassen und DCR auf Lesezugriff beschränken.

## Entscheidung

Wir erlauben `mcp:tax:write` für CIMD und DCR nach ausdrücklicher Freigabe. Die Schritte für beide Registrierungswege stehen im [KI Interface](../KI%20Interface.md#verbinden-und-autorisierung).

### Konsequenzen

- Der [Freigabedialog](../../apps/web/src/app/consent/page.tsx) kennzeichnet die ungeprüfte Identität von DCR-Clients und fordert zur Prüfung der Weiterleitungsadresse auf. Ein irreführender Name kann trotzdem zur Freigabe verleiten.
- Nur [Klasse C](0002-datenklassen-trennen-steuerdaten.md) erreicht MCP. Klasse A, Rohdaten der Klasse B und die ELSTER-Abgabe bleiben in der Web-App.
