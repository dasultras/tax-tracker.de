---
status: accepted
date: 2026-12-03
---

# Ein Fakten-Register mit semantischen Schlüsseln statt Vordruckzeilen

## Kontext

Vordrucke, Zeilennummern und ERiC-Feldkennungen ändern sich jedes Jahr. Tax-Tracker deckt die Jahre 2021–2026 ab ([Scope](../Elster/ERiC.md#scope)).

## Optionen

- Alle Fakten in `entries` mit Zod-`discriminatedUnion` je `kind`, Mapping auf ERiC-Felder je Jahr im Code
- Eine Tabelle je Faktentyp
- Werte je Vordruckzeile speichern

## Entscheidung

Gewählt: ein Fakten-Register, weil ein neues Steuerjahr dann nur das Code-Mapping (`FELDER`, `JAHRESWERTE`) ändert und keine Migration braucht.

### Konsequenzen

- Gut: Ein neuer Faktentyp braucht ein Zod-Schema, aber keine neue Tabelle.
- Gut: Status, Fristen und Pauschalen werden nicht gespeichert, sondern deterministisch berechnet ([Grundprinzipien](../Datenmodell.md)).
- Schlecht: `payload` ist JSON. Feldgenaue Abfragen laufen im Code statt über SQL-Spalten.
