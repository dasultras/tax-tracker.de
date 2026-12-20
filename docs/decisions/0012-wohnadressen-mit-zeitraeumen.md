---
status: accepted
date: 2026-12-20
---

# Wohnadressen haben feste IDs und eigene Zeiträume

## Kontext

Nach [ADR 0009](0009-wohnort-historie-und-pendlerstrecken.md) stand eine fehlende Wohnort-ID für die aktuelle Anschrift. Ein weiterer Umzug konnte dadurch einen vorhandenen Arbeitsweg einer anderen Anschrift zuordnen.

## Optionen

- Die aktuelle Anschrift getrennt halten und bei jedem Umzug betroffene Einträge umschreiben.
- Allen Wohnadressen feste IDs geben und die Zuordnung alter Einträge beim Lesen auflösen.

## Entscheidung

Wir speichern die Adressen mit Zeiträumen in einer Liste im verschlüsselten Profil. Die offene Zeile bestimmt die Postanschrift, der Fahrtag den Wohnort im Kalender. Für alte Einträge ohne ID merkt sich das Profil die ID der damaligen Anschrift.

### Konsequenzen

- Ein Umzug ändert weder bestehende Arbeitswege noch deren Kilometer. Gelöschte Wohnorte erfordern eine bewusste Korrektur.
- In Lücken bleiben Fahrtage ohne Strecke. Der [Cache aus ADR 0011](0011-pendlerstrecken-im-profil.md) gilt für zeitlich überlappende Paare.
- MCP erhält IDs und Zeiträume. Die Anschriften bleiben privat.
