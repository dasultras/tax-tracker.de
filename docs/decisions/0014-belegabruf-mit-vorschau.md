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
- Gut: Die Beleg-ID in der eigenen Spalte `edaten_id` erkennt bei einem neuen Abruf übernommene und inzwischen geänderte Belege. Der `idempotency_key` eines ersetzten Eintrags bleibt erhalten, ein wiederholter MCP-Aufruf legt ihn deshalb nicht neu an.
- Gut: Kommt nach der Vorschau ein Eintrag derselben Art dazu, lehnt der Server die Übernahme ab, damit nichts doppelt zählt.
- Schlecht: Die Übernahme vertraut den Werten, die der Browser aus der Vorschau zurückschickt. `edaten` ist deshalb eine Herkunftsangabe des angemeldeten Nutzers und kein Echtheitsnachweis.
- Schlecht: Jeder Abruf braucht das Passwort erneut. Werte ohne Feld in der App zeigt nur die Vorschau.
- Schlecht: ELSTER gibt Belege erst nach einer Freischaltung heraus, frühestens am Folgetag. Die App schaltet mit demselben Zertifikat frei.
