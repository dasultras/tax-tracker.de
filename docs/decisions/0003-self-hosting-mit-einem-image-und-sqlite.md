---
status: accepted
date: 2026-12-03
---

# Self-Hosting mit einem Image und SQLite

## Kontext

Tax-Tracker kann beim Nutzer selbst laufen, mit Docker Compose ([Self-Hosting](../Self-Hosting.md)). Steuerdaten bleiben so auf dem eigenen Server.

## Optionen

- Ein Image mit drei Entrypoints (`web`, `api`, `eric`), SQLite, Belege im Filesystem oder in S3
- Ein Image je Dienst und ein eigener Datenbankserver

## Entscheidung

Gewählt: ein Image mit SQLite, weil ein Release dann genau ein Artefakt ist und kein Datenbankserver betrieben werden muss.

### Konsequenzen

- Gut: Compose startet alle Dienste aus demselben Image mit unterschiedlichem `command`. Die CI testet alle drei Entrypoints.
- Gut: Ein Backup ist das Datenverzeichnis plus `.env`. `DOCUMENT_STORAGE` wählt `filesystem` oder `s3` für Belege.
- Schlecht: SQLite erlaubt nur einen schreibenden API-Prozess. Horizontal skalieren geht nicht.
- Schlecht: Jeder Container trägt den Code aller Dienste.
