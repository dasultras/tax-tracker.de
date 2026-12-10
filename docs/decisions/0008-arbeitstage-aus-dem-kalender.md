---
status: accepted
date: 2026-12-09
---

# Fahrt- und Homeoffice-Tage kommen aus einem Kalender

## Kontext

`n.wege` und `n.homeoffice` speicherten Tage und Zeitraum als Zahl je Eintrag. Die Zahl musste man selbst zählen. Mit mehreren Arbeitsverhältnissen, Feiertagen, Urlaub und Wechselrhythmen war sie fehleranfällig und für die KI nicht nachvollziehbar.

## Optionen

- Tagesregeln und Ausnahmen je Konto, Tage beim Rechnen ableiten
- Tage weiter je Eintrag speichern, der Kalender schlägt sie nur vor
- Jeden Tag einzeln speichern

## Entscheidung

Gewählt: Regeln und Ausnahmen speichern und daraus rechnen, weil es nur eine Quelle für die Tage gibt und Feiertage, Beschäftigungszeitraum und Rhythmus deterministisch einfließen ([Datenmodell](../Datenmodell.md#2-sqlite-tabellen-drizzle-in-packagesshared)).

### Konsequenzen

- Gut: `von`, `bis` und `tage` entfallen aus den Payloads, die KI pflegt Regeln und Ausnahmen statt Zahlen.
- Gut: Feiertage kommen aus `date-holidays` nach dem Bundesland der BuFa und bleiben für MCP unsichtbar.
- Schlecht: Je Stätte und Jahr gibt es nur einen Arbeitsweg mit einer km-Aufteilung, je Jahr nur einen Homeoffice-Eintrag mit einem Arbeitsplatz-Merker.
- Schlecht: Jeder Tag hat genau eine Art. Fahrt und begünstigte Heimarbeit am selben Tag (z. B. Lehrkräfte ohne anderen Arbeitsplatz) lassen sich noch nicht gemeinsam erfassen.
- Schlecht: Eine Kalenderänderung wirkt auf alle berührten Jahre. Übermittelte Jahre sperren sie deshalb; eine offene Regel lässt sich nur noch nach dem letzten gesperrten Jahr beenden.
- Schlecht: Die Migration verwirft gespeicherte Tageszahlen, weil sich daraus keine Daten ableiten lassen. Arbeitswege und Homeoffice ohne Kalendertage melden einen Fehler, bis der Kalender sie trägt.
- Schlecht: Wer Regeln gezielt auf regionale Feiertage legt, kann aus den Summen auf das Bundesland schließen. Rohwerte wie BuFa und Feiertagsliste bleiben trotzdem verborgen.
