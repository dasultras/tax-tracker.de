# Architekturentscheidungen

Architecture Decision Records (ADRs) im Format [MADR](https://adr.github.io/madr/). Ein ADR hält fest, warum das System so gebaut ist. Wie es aktuell funktioniert, steht in den übrigen Docs.

## Was rein soll

Grundsatzentscheidungen, nach deren Warum in einem Jahr jemand fragen könnte und die der Code nicht beantwortet, etwa Prozessgrenzen, Datenhaltung, öffentliche Schnittstellen oder Laufzeit-Dependencies.

Nicht rein gehören Fachregeln (sie stehen im [Datenmodell](../Datenmodell.md)), CI, Tooling, Code-Stil und Entscheidungen, die nur einen PR betreffen. Die stehen in der PR-Beschreibung.

## Wie

- Ein ADR pro Grundsatzentscheidung. Folgeentscheidungen stehen als Konsequenzen darin, nicht in eigenen ADRs.
- Höchstens 30 Zeilen, ein bis drei Sätze oder Stichpunkte je Abschnitt, nur ernsthaft erwogene Optionen.
- Details nicht wiederholen, sondern auf Code und Docs verlinken.
- Dateiname `NNNN-titel-in-kebab-case.md`, fortlaufend nummeriert. Ein neues ADR kommt mit `status: accepted` in den PR der Umsetzung und in die Übersicht.
- Angenommene ADRs bleiben unverändert. Ändert sich eine Entscheidung, ersetzt sie ein neues ADR. Das alte bekommt nur `status: superseded by ADR-NNNN`, die Übersicht den Hinweis „abgelöst durch NNNN“.

## Übersicht

| ADR                                                     | Entscheidung                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------- |
| [0001](0001-eric-isoliert-im-eigenen-prozess.md)        | ERiC läuft isoliert in einem eigenen Prozess                         |
| [0002](0002-datenklassen-trennen-steuerdaten.md)        | Drei Datenklassen trennen Steuerdaten, nur Klasse C erreicht MCP     |
| [0003](0003-self-hosting-mit-einem-image-und-sqlite.md) | Self-Hosting mit einem Image und SQLite                              |
| [0004](0004-fakten-register-statt-vordruckzeilen.md)    | Ein Fakten-Register mit semantischen Schlüsseln statt Vordruckzeilen |
| [0005](0005-ein-backend-fuer-web-und-mcp.md)            | Web und MCP teilen ein Backend                                       |
| [0006](0006-typisierter-vertrag-von-db-bis-ui.md)       | Ein typisierter Vertrag von der Datenbank bis zur UI                 |
| [0007](0007-eric-im-release-image.md)                   | Das Release-Image enthält ERiC                                       |
| [0008](0008-arbeitstage-aus-dem-kalender.md)            | Fahrt- und Homeoffice-Tage kommen aus einem Kalender                 |
| [0009](0009-wohnort-historie-und-pendlerstrecken.md)    | Pendlerstrecken (abgelöst durch 0012)                                |
| [0010](0010-mcp-schreibzugriff-fuer-cimd-und-dcr.md)    | CIMD- und DCR-Clients dürfen nach Freigabe über MCP schreiben        |
| [0011](0011-pendlerstrecken-im-profil.md)               | Pendlerstrecken werden verschlüsselt im Profil gespeichert           |
| [0012](0012-wohnadressen-mit-zeitraeumen.md)            | Wohnadressen haben feste IDs und eigene Zeiträume                    |
| [0013](0013-profil-bei-uebermittlung.md)                | Echtübermittlungen speichern den verwendeten Profilstand             |
| [0014](0014-belegabruf-mit-vorschau.md)                 | Die App speichert nur ausgewählte Werte aus ELSTER-Bescheinigungen   |
| [0015](0015-karten-im-chat-mit-mcp-apps.md)             | Karten im Chat verwenden MCP Apps                                    |
| [0016](0016-einrichtung-und-abruf-im-chat.md)           | Einrichtung und Abruf aus dem Chat brauchen eine Web-Session         |
| [0017](0017-einmal-adresse-fuer-belege.md)              | Die Belegkarte lädt Dateien über eine Einmal-Adresse hoch            |

## Vorlage

```markdown
---
status: accepted
date: YYYY-MM-DD
---

# Gewählte Lösung als kurzer Satz

## Kontext

Welches Problem, welche Randbedingung?

## Optionen

- Gewählte Option
- Verworfene Option

## Entscheidung

Gewählt: „Gewählte Option“, weil …

### Konsequenzen

- Gut: …
- Schlecht: …
```
