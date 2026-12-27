---
status: accepted
date: 2026-12-03
---

# Drei Datenklassen trennen Steuerdaten, nur Klasse C erreicht MCP

## Kontext

Die App verarbeitet Zertifikat und PIN, Identitäts- und Bankdaten sowie Steuerfakten. Über MCP liest ein KI-Client mit, dessen Verarbeitung wir nicht kontrollieren.

## Optionen

- Drei [Datenklassen](../Datenmodell.md#1-datenklassen--sicherheitsgrenzen) mit eigener Ablage, Verschlüsselung und Sichtbarkeit
- Alle Daten gleich behandeln, Schutz nur über Auth

## Entscheidung

Gewählt: drei Datenklassen, weil der KI-Client so mit den Steuerfakten arbeiten kann, ohne Identität, Bankdaten oder Zertifikat zu sehen.

### Konsequenzen

- Gut: Klasse A und B liegen mit AES-256-GCM über `seal()`/`open()` verschlüsselt, mit getrennten Schlüsseln `CERT_KEY` und `DATA_KEY`. Die PIN wird nie gespeichert.
- Gut: MCP sieht von Klasse B nur `filled`-Flags. Ein Test prüft, dass kein Klartext aus Klasse B in einer MCP-Antwort landet.
- Schlecht: Jede neue Spalte und jedes neue Tool braucht eine Klassenzuordnung. Klasse-B-Felder lassen sich nicht per SQL abfragen.
- Schlecht: Ein bösartiger Client mit Schreibrecht kann Werte wie eine Postleitzahl raten, in Titel schreiben und an der Schwärzung ablesen, ob er richtig lag. Wir nehmen das hin, weil der Nutzer dieses Recht dem Client selbst geben muss.
- Schlecht: Geht `DATA_KEY` verloren, sind Profile und Belege nicht mehr lesbar.
