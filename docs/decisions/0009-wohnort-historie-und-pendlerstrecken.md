---
status: superseded by ADR-0012
date: 2026-12-18
---

# Der Kalender ordnet jede Fahrt einem Wohnort und einer Tätigkeitsstätte zu

## Kontext

Nach einem Umzug kann sich die Entfernung zur selben Tätigkeitsstätte ändern. Der Kalender aus [ADR 0008](0008-arbeitstage-aus-dem-kalender.md) fasste diese Fahrten bisher zusammen. Anschriften gehören zur Klasse B.

## Optionen

- Frühere Anschriften mit letztem Wohntag im verschlüsselten Profil speichern und die Strecken ableiten.
- Für jeden Arbeitsweg eigene Gültigkeitszeiträume erfassen und mit dem Profil abgleichen.

## Entscheidung

Wir speichern die Wohnhistorie im Profil. Der letzte Wohntag bestimmt den Beginn des nächsten Wohnorts eindeutig. Der [Kalender](../../packages/shared/src/steuer/kalender.ts) schneidet diese Zeiträume mit den Beschäftigungszeiten und dem Steuerjahr. Damit entfällt die doppelte Pflege von Umzügen.

### Konsequenzen

- Bestehende Arbeitswege beziehen sich auf die aktuelle Anschrift. Frühere Wohnorte brauchen eigene Einträge für ihre Entfernungen.
- MCP erhält nur Kennungen, neutrale Namen, Zeiträume und Fahrtsummen. Umzugszeitpunkte sind dadurch erkennbar.
- Gleichzeitige Wohnsitze und mehrere Umzüge am selben Tag lassen sich nicht abbilden.
