---
status: accepted
date: 2026-12-07
---

# Das Release-Image enthält ERiC

## Kontext

Compose startet drei isolierte Dienste aus einem Image ([ADR 0003](0003-self-hosting-mit-einem-image-und-sqlite.md)). Ein SDK-Mount koppelt den Dienst an eine separat installierte ERiC-Version. Der Lizenzvertrag erlaubt die Weitergabe als Teil des eigenen Produkts ([Lizenz und Weitergabe](../Elster/ERiC.md#lizenz-und-weitergabe)).

## Optionen

- Die ERiC-Laufzeit in das gemeinsame Release-Image aufnehmen
- Die ERiC-Laufzeit per SDK-Mount oder über ein zweites Service-Image bereitstellen

## Entscheidung

Gewählt: die ERiC-Laufzeit gehört ins gemeinsame Release-Image. Ein Release liefert App-Code, kompatible Bibliotheken und deren Lizenz als Einheit. Ein Update zieht diese Teile gemeinsam ein.

### Konsequenzen

- Gut: Ein Image pro Release und ein fester SDK-Stand für Web, API und ERiC.
- Gut: Der ERiC-Dienst läuft weiterhin als eigener Prozess ([ADR 0001](0001-eric-isoliert-im-eigenen-prozess.md)).
- Schlecht: Das Image enthält die zusätzlichen Bibliotheken. Auf ARM-Hosts brauchen alle drei Container amd64-Emulation.
