---
status: accepted
date: 2026-12-03
---

# ERiC läuft isoliert in einem eigenen Prozess

## Kontext

ERiC ist eine native C-Bibliothek. Aufrufe blockieren den Event-Loop, laufen strikt seriell und erlauben nur eine Instanz pro Prozess ([Messungen](../Elster/ERiC.md#harte-laufzeit-beschränkungen)). Die Lizenz verbietet die Weitergabe des SDK.

## Optionen

- Eigener Prozess `apps/eric`, angebunden per `bun:ffi`
- Aufrufe direkt im API-Prozess
- Mitgelieferte Java-Bindung als eigener Dienst

## Entscheidung

Gewählt: eigener Prozess mit `bun:ffi`, weil ein blockierender Aufruf im API-Prozess alle parallelen Requests ausbremsen würde und `bun:ffi` die C-Bibliothek ohne JVM lädt.

### Konsequenzen

- Gut: Die API bleibt reaktionsfähig. Der ERiC-Container läuft schreibgeschützt mit `tmpfs`.
- Gut: Das Image enthält kein SDK. Compose bindet es schreibgeschützt ein, die CI prüft, dass keine ERiC-Bibliothek im Image landet.
- Schlecht: Self-Hoster beschaffen das SDK selbst ([Setup](../../packages/eric/README.md#setup)). Ohne SDK fallen Finanzamtsuche, Validierung und PDF-Vorschau aus.
- Schlecht: Das Image braucht Debian statt Alpine, weil ERiC gegen glibc gelinkt ist, und ERiC gibt es unter Linux nur für x86_64.
