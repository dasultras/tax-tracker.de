---
status: accepted
date: 2026-12-23
---

# Echtübermittlungen speichern den verwendeten Profilstand

## Kontext

Der [Kalender](0008-arbeitstage-aus-dem-kalender.md) leitet Fahrtage aus Arbeitsstätten, Wohnorten und regionalen Feiertagen ab. Ein Umzug oder ein Jobwechsel konnte dadurch nachträglich die Pendlerpauschale einer abgegebenen Erklärung ändern.

## Optionen

- Den Profilstand mit der Echtübermittlung verschlüsselt speichern.
- Profiländerungen sperren, sobald sie ein abgegebenes Jahr betreffen.

## Entscheidung

Wir speichern den Profilstand vor dem Versand, weil die Verbindung nach dem Eingang bei ELSTER abbrechen kann. Damit bleibt das Profil für spätere Jahre frei bearbeitbar. Die Jahresberechnung verwendet weiter dieselben Regeln für Entwürfe und abgegebene Erklärungen.

### Konsequenzen

- Die [Datenhaltung](../Datenmodell.md) enthält pro bestätigter oder ungeklärter Echtübermittlung eine weitere verschlüsselte Kopie der Stammdaten. MCP muss auch frühere Bezeichnungen schwärzen.
- Für frühere Übermittlungen lässt sich der damalige Profilstand nicht rekonstruieren. Diese Jahre rechnen weiter mit dem aktuellen Profil.
