---
status: accepted
date: 2026-12-26
---

# Die Belegkarte lädt Dateien über eine Einmal-Adresse hoch

## Kontext

Die [Karte im Chat](0015-karten-im-chat-mit-mcp-apps.md) läuft in einer Sandbox ohne Web-Session. Wer dort einen Beleg auswählt, soll ihn direkt an Tax-Tracker schicken können. Der Dateiinhalt darf das Modell nicht erreichen.

## Optionen

- Der Karte eine kurzlebige Adresse für genau einen Upload geben
- Für jeden Upload die Belegseite der Web-App öffnen

## Entscheidung

Wir wählen die Einmal-Adresse, damit die Datei im Chat ausgewählt werden kann. Mit Schreibrecht erhält die Karte die Adresse in `_meta`. Das Token steht im URL-Fragment und die Karte sendet es im Authorization-Header, damit es aus den Zugriffslogs der Web-App und der API bleibt.

### Konsequenzen

- Der Host sieht die Adresse und könnte sie selbst verwenden. Sie erlaubt nur einen Upload der [Klasse C](../Datenmodell.md#1-datenklassen--sicherheitsgrenzen) für das Konto, das sie angefordert hat.
- Der [API-Prozess](../../apps/api/src/services/document-uploads.ts) verbraucht das Token vor dem Lesen der Datei. Bei einem Neustart verfallen alle offenen Adressen. Mehrere Prozesse bräuchten einen gemeinsamen Speicher mit atomarer Entnahme.
- Blockiert der Host oder der Browser den Upload aus dem Chat, verweist die Karte auf die Belegseite der Web-App. Bei einer privaten IP kann der Browser den Zugriff sperren, deshalb braucht der E2E-Test die Berechtigung `local-network-access`.
