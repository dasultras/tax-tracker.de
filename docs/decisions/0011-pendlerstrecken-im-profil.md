---
status: accepted
date: 2026-12-20
---

# Der Server speichert Entfernungsvorschläge im verschlüsselten Profil

## Kontext

Profil, Belege und Kalender brauchen dieselbe Entfernung je Strecke aus [ADR 0009](0009-wohnort-historie-und-pendlerstrecken.md). Jede Neuberechnung gibt Anschriften und Koordinaten an externe Dienste weiter. Die Vorschläge gehören nach [ADR 0002](0002-datenklassen-trennen-steuerdaten.md) zur Klasse B.

## Optionen

- Beim Speichern des Profils fehlende Strecken berechnen und die Ergebnisse verschlüsselt ablegen.
- Bei jeder Auswahl eine Berechnung auf Anforderung anbieten.

## Entscheidung

Der Server berechnet fehlende Strecken nach bestätigter Kenntnisnahme beim Speichern. Er legt die vollen Kilometer und einen Prüfwert der Anschriften zusammen mit dem Profil ab. So bleiben die Vorschläge ohne erneute Anfrage verfügbar und veraltete Treffer entfallen im selben Schreibvorgang.

### Konsequenzen

- Die Web-App erhält IDs und Kilometer. Erst ein gespeicherter Arbeitsweg ist ein für MCP sichtbarer Fakt.
- Ein Ausfall verzögert das Speichern höchstens um das Zeitbudget. Fehlende Werte lassen sich manuell eintragen und beim nächsten Speichern des Profils erneut abfragen.
- Bei parallelen Änderungen verwirft der Server den überholten Schreibvorgang. Die lokalen Eingaben bleiben erhalten.
