---
status: accepted
date: 2026-12-23
---

# Der Belegabruf speichert nur ausgewählte Werte aus einer Vorschau

## Kontext

ELSTER liefert über ERiC die Meldungen von Arbeitgebern, Krankenkassen und Behörden. Die Belege enthalten mehr, als die App braucht, etwa Identitätsdaten und die Art einer Lohnersatzleistung. Manche Werte hat der Nutzer schon selbst erfasst.

## Optionen

- Vorschau im Browser, gespeichert werden nur ausgewählte Einträge
- Alles automatisch übernehmen, der Nutzer räumt danach auf
- Rohbelege als Klasse B verschlüsselt speichern und daraus Einträge ableiten

## Entscheidung

Gewählt: Vorschau mit Auswahl, weil doppelte Einträge die Steuer verfälschen und nur der Nutzer entscheiden kann, welcher Wert gilt. Neue Belege sind vorausgewählt. Gibt es schon einen Eintrag derselben Art, wählt der Nutzer zwischen Ersetzen, Hinzufügen und Auslassen.

### Konsequenzen

- Gut: Rohbelege bleiben im Arbeitsspeicher. Übernommene Werte sind normale Einträge der [Klasse C](../Datenmodell.md) mit `herkunft: 'edaten'` und über MCP lesbar. Den Abruf selbst gibt es nur in der Web-App, weil er Zertifikat und Passwort braucht.
- Gut: Die Beleg-ID im `idempotency_key` erkennt bei einem neuen Abruf übernommene und inzwischen geänderte Belege.
- Schlecht: Jeder Abruf braucht das Passwort erneut. Werte ohne Feld in der App zeigt nur die Vorschau.
- Schlecht: ELSTER gibt Belege erst nach einer Freischaltung heraus, frühestens am Folgetag. Die App schaltet mit demselben Zertifikat frei.
