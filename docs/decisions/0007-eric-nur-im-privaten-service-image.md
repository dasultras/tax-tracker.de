---
status: accepted
date: 2026-12-06
---

# ERiC kommt nur über ein privates Service-Image in Deployments und CI

## Kontext

Das öffentliche Image enthält kein ERiC, Compose bindet das SDK per Host-Mount ein ([ADR 0001](0001-eric-isoliert-im-eigenen-prozess.md)). Für den Eigenbetrieb und native Tests in der CI soll ERiC fest im Image liegen. Der Lizenzvertrag erlaubt die Weitergabe nur als Teil des eigenen Produkts ([Lizenz und Weitergabe](../Elster/ERiC.md#lizenz-und-weitergabe)).

## Optionen

- Privates Image `tax-tracker-eric`: Stage `eric` im eigenen Dockerfile mit ERiC-Dienst, `lib/` und `lizenz.pdf`, gebaut aus dem Original-JAR in einem privaten Repo
- Allgemeines ERiC-Base-Image, auf dem andere Images aufbauen
- ERiC im öffentlichen Image

## Entscheidung

Gewählt: privates Service-Image, weil ERiC darin nur als Teil von Tax-Tracker vorkommt und außer dem Betreiber niemand es bezieht. Ein Base-Image wäre eine isolierte Weitergabe. Ein öffentliches Image setzt den Abgleich der Hinweise in der App mit § 5 und § 15 der ausgelieferten ERiC-Lizenzfassung und die Produktivfreigabe voraus.

### Konsequenzen

- Gut: `eric` läuft ohne SDK-Mount, und die CI testet `main` mit echtem ERiC, gepinnt per Tag und Digest.
- Gut: Öffentliches Image, Actions-Cache und Pull Requests bleiben ERiC-frei.
- Schlecht: Nur `linux/amd64`. Self-Hoster binden ERiC weiter selbst ein.
- Schlecht: Der Publish braucht ein privates SDK-Repo, ein geschütztes Environment und ein Token mit Ablaufdatum.
