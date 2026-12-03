# Architekturentscheidungen

Architecture Decision Records (ADRs) im Format [MADR](https://adr.github.io/madr/), bewusst schlank.

## Wann ein ADR

Nur für Architekturentscheidungen: Sie legen die Struktur des Systems fest und lassen sich später nur mit Aufwand ändern, etwa Prozessgrenzen, Datenhaltung, öffentliche Schnittstellen oder Laufzeit-Dependencies.

CI, Tooling, Code-Stil, Workflow und Entscheidungen, die nur einen PR betreffen, gehören in die PR-Beschreibung.

## Kurz halten

- Ein ADR hat höchstens 30 Zeilen. Jeder Abschnitt hat ein bis drei Sätze oder Stichpunkte.
- Es hält die Entscheidung fest, nicht den Weg dorthin.
- Details stehen im Code und in den Docs. Das ADR verlinkt sie, statt sie zu wiederholen.
- Nur ernsthaft erwogene Optionen, meist zwei oder drei.

## Regeln

- Dateiname `NNNN-titel-in-kebab-case.md`, fortlaufend ab `0001`.
- Ein neues ADR kommt im selben PR wie die Umsetzung, mit `status: accepted`. Bereits getroffene Entscheidungen dürfen nachträglich erfasst werden.
- Angenommene ADRs werden inhaltlich nicht mehr geändert. Eine neue Entscheidung bekommt ein neues ADR, das alte nur den Status `superseded by [ADR-NNNN](NNNN-titel.md)`.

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
