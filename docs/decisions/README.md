# Architekturentscheidungen

Dieser Ordner enthält Architecture Decision Records (ADRs) im Format [MADR](https://adr.github.io/madr/).

## Wann ein ADR

Nur für Architekturentscheidungen: Sie legen die Struktur des Systems fest und lassen sich später nur mit Aufwand ändern. Beispiele:

- Prozess- und Paketgrenzen, etwa der isolierte ERiC-Prozess
- Datenhaltung, Datenklassen und Verschlüsselung
- Öffentliche Schnittstellen wie HTTP-API, MCP und Auth
- Laufzeit-Dependencies und Infrastruktur

Kein ADR brauchen CI, Tooling, Code-Stil, Workflow und Entscheidungen, die nur einen PR betreffen. Die stehen in der PR-Beschreibung.

## Regeln

- Dateiname `NNNN-titel-in-kebab-case.md`, fortlaufend ab `0001`.
- Das ADR kommt im selben PR wie die Umsetzung, mit `status: accepted`. Der Merge ist die Annahme.
- Angenommene ADRs werden inhaltlich nicht mehr geändert. Eine neue Entscheidung bekommt ein neues ADR, das alte nur den Status `superseded by [ADR-NNNN](NNNN-titel.md)`.
- Pflicht sind Kontext und Problemstellung, Betrachtete Optionen und Entscheidung. Die übrigen Abschnitte nur, wenn sie etwas beitragen.

## Vorlage

```markdown
---
status: accepted
date: YYYY-MM-DD
---

# Gelöstes Problem und gewählte Lösung in einer Zeile

## Kontext und Problemstellung

Zwei bis drei Sätze, gern als Frage.

## Entscheidungstreiber

- …

## Betrachtete Optionen

- Option A
- Option B

## Entscheidung

Gewählt: „Option A“, weil …

### Konsequenzen

- Gut, weil …
- Schlecht, weil …

### Bestätigung

Wie die Umsetzung geprüft wird, etwa durch einen Test oder ein Review.

## Vor- und Nachteile der Optionen

### Option A

- Gut, weil …
- Schlecht, weil …

## Weitere Informationen

Links zu Issues, PRs und verwandten ADRs.
```
