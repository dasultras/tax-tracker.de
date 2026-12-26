---
status: accepted
date: 2026-12-26
---

# Einrichtung und Abruf aus dem Chat brauchen eine Web-Session

## Kontext

Die [Karten im Chat](0015-karten-im-chat-mit-mcp-apps.md) sollen zeigen, ob ein Abruf möglich ist. Der Host sieht auch Daten in `_meta`. Zertifikate, Passwort und persönliche Angaben bleiben nach [ADR 0002](0002-datenklassen-trennen-steuerdaten.md) privat.

## Optionen

- Den Einrichtungsstand im Chat anzeigen und die jeweilige Aufgabe in der Web-App öffnen
- Für den gesamten Ablauf auf die Web-App verweisen

## Entscheidung

Der Chat zeigt den Einrichtungsstand, damit du fehlende Schritte vor dem Abruf erkennst. Zum Zertifikat erhält er ausschließlich die Information, ob ein gültiges persönliches Zertifikat vorliegt. Die Web-App bestimmt anhand der Session, welches Konto und welcher Schritt an der Reihe sind.

### Konsequenzen

- Der Link enthält nur den Pfad und beim Abruf das Steuerjahr. Ein MCP-Token gewährt keinen Zugriff auf die Seite.
- Abgelaufene, fehlende und Testzertifikate lassen sich im Chat nicht unterscheiden.
- Nach der Rückkehr liest die Karte den Stand erneut. Die [Vorschau](0014-belegabruf-mit-vorschau.md) bleibt im Browser.
