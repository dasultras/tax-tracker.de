# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Menschen, die ihre deutsche Einkommensteuererklärung selbst machen und dafür ohnehin mit Claude oder ChatGPT arbeiten.
  Etwas tech-affiner als der Durchschnitt, das Produkt soll aber für jeden verständlich bleiben (Quelle: DESIGN.md).
- Erster konkreter Fall ist ein Arbeitnehmer mit Depot und Krypto (Anlagen N, KAP, SO). _Abgeleitet aus dem
  `steuerberater`-Skill, nicht ausdrücklich als Zielgruppe bestätigt._
- Für den Einstieg gehen wir von Self-Hosting aus. Wer die Instanz betreibt und wer sie nutzt, ist dieselbe Person.

## Product Purpose

Tax-Tracker soll von Belegen und Angaben bis zur ELSTER-Abgabe führen. Erfolg heißt, dass niemand mehr eine Übersicht
in ein Formular abtippen muss.

## Positioning

Der Chat ist der Einstieg für Erfassung und Zuordnung. In der Web-App bleiben die Ergebnisse für den Nutzer
einsehbar und korrigierbar.

## Operating Context

- Die Projekt-Homepage dient als Einstieg für Interessierte.
- Die [MCP-Anleitung](docs/KI%20Interface.md#verbinden-und-autorisierung) beschreibt die Verbindung mit dem Chat.
- Fachlicher Anker sind die ERiC-Feldkennungen (z. B. `E0102102`) aus der Plausibilitätsprüfung.
- Die [Datenklassen](docs/Datenmodell.md#1-datenklassen--sicherheitsgrenzen) legen fest, welche Angaben der Chat
  verarbeiten darf.

## Capabilities and Constraints

- [Aktuelle Funktionen](README.md#features) und [offene Produktvorhaben](APP.md#offene-punkte).
- Anlagen G und EÜR sind für später vorgesehen.
- Die steuerliche Beratung bleibt außerhalb des Funktionsumfangs (StBerG).
- Jeder erfasste Wert trägt seine Herkunft.

## Brand Commitments

- Name: Tax-Tracker. Oberfläche auf Deutsch, Ansprache per Du.
- Ton, Darstellung und Platzierung des StBerG-Hinweises stehen im [Designsystem](DESIGN.md#overview).

## Evidence on Hand

- [ERiC-Messwerte](docs/Elster/ERiC.md) und [ELSTER-Feldlisten](docs/Elster/Steuererklärung.md).
- Es gibt keine Kundenstimmen, Nutzerzahlen, Preise, Zertifizierungen oder Presse. Nichts davon erfinden.
- Hosting und AVV mit dem Modellanbieter sind offen. Aussagen zum Datenschutz auf die belegbaren Eigenschaften der
  [Architektur](README.md#architecture) und [Datenklassen](docs/Datenmodell.md#1-datenklassen--sicherheitsgrenzen) stützen.

## Product Principles

1. Erfassen und rechnen, nicht beraten.
2. Der Chat erfasst, der Server entscheidet: Ungültiges wird abgelehnt, nichts wird halb gespeichert.
3. Sensibles bleibt außerhalb des Modells.
4. Nichts geht ohne ausdrückliche Bestätigung ans Finanzamt.
5. Jede Zahl ist bis zu ihrem Beleg und ihrem ELSTER-Feld nachvollziehbar.
