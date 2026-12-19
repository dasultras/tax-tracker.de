---
status: accepted
date: 2026-12-19
---

# CIMD- und DCR-Clients dürfen nach Freigabe über MCP schreiben

## Kontext

Auch wer einen Chat mit reinem DCR-Support nutzt, soll Steuerdaten erfassen und korrigieren können. Bei öffentlicher DCR kann jeder einen vertraut klingenden Namen wählen. Bei CIMD stammen die Metadaten von der HTTPS-Adresse der Client-ID.

## Optionen

- Schreibzugriff bei beiden Registrierungswegen nach ausdrücklicher Freigabe erlauben.
- Nur CIMD-Clients schreiben lassen und DCR auf Lesezugriff beschränken.

## Entscheidung

Wir erlauben [`mcp:tax:write`](../../apps/api/src/auth.ts) für beide Wege, damit die Erfassung im Chat unabhängig vom Registrierungsverfahren funktioniert. Der Client muss den Scope bei der Autorisierung anfordern, bei DCR zusätzlich bei der Registrierung. Wer mit einem freigeschalteten Konto angemeldet ist, entscheidet über die Freigabe.

### Konsequenzen

- Der [Freigabedialog](../../apps/web/src/app/consent/page.tsx) kennzeichnet die ungeprüfte Identität von DCR-Clients und fordert zur Prüfung der Weiterleitungsadresse auf. Ein irreführender Name kann trotzdem zur Freigabe verleiten.
- Nur [Klasse C](0002-datenklassen-trennen-steuerdaten.md) erreicht MCP. Klasse A, Rohdaten der Klasse B und die ELSTER-Abgabe bleiben in der Web-App.
