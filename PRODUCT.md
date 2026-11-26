# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Menschen, die ihre deutsche Einkommensteuererklärung selbst machen und dafür ohnehin mit Claude oder ChatGPT arbeiten.
  Etwas tech-affiner als der Durchschnitt, das Produkt soll aber für jeden verständlich bleiben (Quelle: DESIGN.md).
- Erster konkreter Fall ist ein Arbeitnehmer mit Depot und Krypto (Anlagen N, KAP, SO). _Abgeleitet aus dem
  `steuerberater`-Skill, nicht ausdrücklich als Zielgruppe bestätigt._
- Betrieb ist self-hosted (Docker Compose). Wer die Instanz betreibt und wer sie nutzt, ist zum Start dieselbe Person.
  _Abgeleitet aus APP.md._

## Product Purpose

Tax-Tracker hilft beim Erstellen der Einkommensteuererklärung: Belege und Daten werden strukturiert erfasst, einer Anlage
zugeordnet, geprüft und am Ende direkt an ELSTER übermittelt. Erfolg heißt, dass niemand mehr eine Übersicht in ein
Formular abtippen muss.

## Positioning

- Das Modell ist das Interface. Erfasst, ergänzt, abgefragt und kategorisiert wird im Chat über einen MCP-Server, die
  Web-App ist die visuelle Kontrolle dahinter.
- Gerechnet wird auf dem Server. Steuerberechnung, Pauschalen und Grenzwerte sind deterministischer Code, das Modell
  schätzt nichts.
- Direkte ELSTER-Übermittlung über ERiC statt einer Liste zum Abtippen.

## Operating Context

- Primär: Chat in Claude oder ChatGPT, verbunden über einen Connector (OAuth) mit dem MCP-Server unter `/mcp`.
- Öffentlich: Homepage und Guides als Anlaufstelle und Vertrauensbasis.
- Sekundär: Web-App zum Ansehen, Prüfen und manuellen Korrigieren. Zertifikate werden nur hier hochgeladen und
  verwaltet.
- Fachlicher Anker sind die ERiC-Feldkennungen (z. B. `E0102102`) aus der Plausibilitätsprüfung.
- Daten sind in Klassen geteilt: A geht nie an die KI (Zugangsdaten, Schlüssel), B trägt der Nutzer selbst ein und die KI
  sieht nur „gefüllt oder nicht“ (Steuernummer, Identität, Adresse, IBAN), C darf die KI sehen (Beträge, Belege,
  Kategorien).

## Capabilities and Constraints

- Stand heute: Durchstich „Erfassen → Prüfen → PDF-Vorschau“ für ESt 1 A und Anlage N (VZ 2022–2025) über Web-App und
  `/mcp`. Anmeldung per OIDC mit verifizierter E-Mail-Allowlist, `/mcp` über OAuth 2.1 abgesichert (Klasse-C-Steuer-Tools
  mit automatischem Klasse-B-Leak-Test), verschlüsseltes Steuerprofil (Klasse B), verschlüsselter Belegspeicher in
  Garage-S3, Anlage-N-Erfassung, deterministische Berechnung, Live-ERiC-Validierung mit Klasse-B-Schwärzung,
  RAM-PDF-Vorschau und Docker-Compose-Stack stehen. KAP/SO/SA/VOR/Mob und ELSTER-Übermittlung folgen.
- Geplant: Belege erfassen und kategorisieren, Anlagen N, KAP, SO (später G, EÜR), Veranlagungszeiträume, Validierung
  und Übermittlung über ERiC, Anmeldung ohne Passwort (OAuth, Magic Link, Passkeys).
- Keine Steuerberatung im Sinne des StBerG. Das Produkt erfasst, sortiert, rechnet und validiert, es berät nicht.
- Zertifikatsdateien und Passwörter werden nie über den KI-Chat erfasst.
- Die Abgabe ist ein eigener, ausdrücklicher Schritt mit Bestätigung durch den Nutzer.
- Jeder Wert trägt seine Herkunft: vom Beleg, vom Nutzer oder geschätzt.
- Offen: Datenmodell, eigene Hersteller-ID (bis dahin Test-ID), VaSt-Belegabruf, Hosting und AVV mit dem Modellanbieter.

## Brand Commitments

- Name: Tax-Tracker. Oberfläche auf Deutsch, Ansprache per Du.
- Ton: klar geführt, modern, funktional. Spielerisch, aber professionell.
- Kein Dark Mode.
- Der Hinweis „keine Steuerberatung“ erscheint als Fuß- oder Randnotiz, nie als greller Warnbanner.
- Visuelle Festlegungen stehen in DESIGN.md.

## Evidence on Hand

- ERiC-Messwerte und Verhalten: `docs/Elster/ERiC.md`. Feldlisten und Datenklassen: `docs/Elster/Steuererklärung.md`.
- Es gibt keine Kundenstimmen, Nutzerzahlen, Preise, Zertifizierungen oder Presse. Nichts davon erfinden.
- Aussagen zu DSGVO und Hosting sind noch nicht abschließend geklärt (siehe Offene Punkte in `docs/KI Interface.md`).
  Formulierungen müssen sich auf das beschränken, was die Architektur hergibt: self-hosted, Datenklassen, Zertifikate
  außerhalb des Chats.

## Product Principles

1. Erfassen und rechnen, nicht beraten.
2. Der Chat erfasst, der Server entscheidet: Ungültiges wird abgelehnt, nichts wird halb gespeichert.
3. Sensibles bleibt außerhalb des Modells.
4. Nichts geht ohne ausdrückliche Bestätigung ans Finanzamt.
5. Jede Zahl ist bis zu ihrem Beleg und ihrem ELSTER-Feld nachvollziehbar.
