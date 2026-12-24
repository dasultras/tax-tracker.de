---
status: accepted
date: 2026-12-23
---

# Die App speichert nur ausgewählte Werte aus ELSTER-Bescheinigungen

## Kontext

Über „Vorausgefüllte Steuererklärung (Abruf von Bescheinigungen)“ liefert ELSTER die Meldungen von Arbeitgebern, Krankenkassen und Behörden. Die Bescheinigungen enthalten mehr, als die App braucht, etwa Identitätsdaten und die Art einer Lohnersatzleistung. Manche Werte hat der Nutzer schon selbst erfasst.

## Optionen

- Vorschau im Browser, gespeichert werden nur ausgewählte Einträge
- Alles automatisch übernehmen, der Nutzer räumt danach auf
- Originalbescheinigungen als Klasse B verschlüsselt speichern und daraus Einträge ableiten

## Entscheidung

Gewählt: „Vorschau im Browser“, weil der Nutzer so vor dem Speichern entscheiden kann, welche Werte seine eigenen Einträge ergänzen oder ersetzen.

Die Vorschau ordnet Bescheinigungen zuerst über `edaten_id` zu, dann über gleiche Werte. Bei gleichem Arbeitgeber entscheidet der geringste Abstand beim Bruttolohn. Bei Krankenversicherung und Lohnersatz reichen abweichende Werte für eine Zuordnung nur, wenn es insgesamt genau eine Bescheinigung im Abruf und einen Eintrag dieser Art im Steuerjahr gibt.

Bei Gleichstand oder unklarer Zuordnung entscheidet der Nutzer, welcher Eintrag dazugehört. Eine falsche Zuordnung kann einen eigenen Eintrag überschreiben oder einen Lohn doppelt zählen. Neue Bescheinigungen sind vorausgewählt. Bei abweichenden Werten entscheidet der Nutzer, welche gelten.

### Konsequenzen

- Gut: Originalbescheinigungen bleiben im Arbeitsspeicher. Übernommene Werte sind normale Einträge der [Klasse C](../Datenmodell.md) mit `herkunft: 'edaten'` und über MCP lesbar. Den Abruf selbst gibt es nur in der Web-App, weil er Zertifikat und Passwort braucht.
- Gut: An `edaten_id` erkennt die App auch geänderte Bescheinigungen beim nächsten Abruf. Beim Ersetzen bleiben Titel und Belegdatei erhalten. Der `idempotency_key` eines ersetzten Eintrags bleibt erhalten, ein wiederholter MCP-Aufruf legt ihn deshalb nicht neu an.
- Gut: Kommt nach der Vorschau ein Eintrag derselben Art dazu, lehnt der Server die Übernahme ab, damit nichts doppelt zählt.
- Schlecht: Die Übernahme vertraut den Werten, die der Browser aus der Vorschau zurückschickt. `edaten` ist deshalb eine Herkunftsangabe des angemeldeten Nutzers und kein Echtheitsnachweis.
- Schlecht: Jeder Abruf braucht das Passwort erneut. Werte ohne Feld in der App zeigt nur die Vorschau.
- Schlecht: ELSTER gibt Bescheinigungen erst nach einer Freischaltung heraus, frühestens am Folgetag. Die App schaltet mit demselben Zertifikat frei.
