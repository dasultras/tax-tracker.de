---
version: alpha
name: Tax-Tracker
description: Klar geführt, modern, clean, funktional (Sovereign Velvet).
colors:
  # Sovereign Velvet: Midnight Plum als strukturgebendes Primary,
  # Bordeaux-Berry (#6B143C) als nobler Akzent auf warmem Alabaster-Hintergrund (#FAF8FB)
  # shadcn-Konvention, damit sie 1:1 den CSS-Variablen entsprechen.
  primary: "#220B1E"
  primary-foreground: "#FFFFFF"
  accent: "#6B143C"
  accent-foreground: "#FFFFFF"
  accent-subtle: "#F7E8EF"
  accent-subtle-foreground: "#6B143C"
  background: "#FAF8FB"
  foreground: "#220B1E"
  muted-foreground: "#70536A"
  card: "#FFFFFF"
  border: "#EBDBE5"
  destructive: "#D64545"
typography:
  font-family-sans: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif'
  font-family-mono: '"JetBrains Mono", "SF Mono", Menlo, monospace'
  wordmark:
    fontFamily: "{typography.font-family-sans}"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: -0.03em
  headline-lg:
    fontFamily: "{typography.font-family-sans}"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.03em
  body-md:
    fontFamily: "{typography.font-family-sans}"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label-sm:
    fontFamily: "{typography.font-family-sans}"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.3
  mono-code:
    fontFamily: "{typography.font-family-mono}"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: 8px
  md: 10px
  lg: 12px
  full: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
components:
  screen:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.headline-lg}"
  screen-subtitle:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.body-md}"
  glass-surface:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  glass-nav:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.full}"
    padding: "{spacing.sm}"
  tab-item-active:
    textColor: "{colors.accent}"
    typography: "{typography.label-sm}"
  tab-item-inactive:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label-sm}"
---

## Overview

Ziel: klar geführt, modern, clean, funktional

- Kein Dark Mode, Professional Look vom Light Mode
- Zielgruppe sind Leute die ein wenig Tech-affiner sind, ist aber für jeden gedacht
- Soll spielerisch, aber professionell und modern wirken

Landing Page:

- Hero Section: "Tax-Tracker" + kurze Beschreibung + Call-to-Action Button
- "So funktioniert es"
  - zB LLM/MCP Integration Showcase: Ein Mockup oder Visual, wie Claude/ChatGPT direkt über den Server Rückfragen zur Steuer stellt ("Wie hoch ist meine Homeoffice-Pauschale für 2024?")
- Die Daten sind sicher (DSGVO-konform)
- Installation
- FAQ-Accordion: Häufige Fragen (zB "Ersetzt das WISO/Elster?", "Wie binde ich mein Depot an?", "Ist das legal?").

Fuß- oder Randnotizen weisen darauf hin, dass dies keine Steuerberatung (nach StBerG) ist und der Server rein zur deterministischen Berechnung, Sortierung und Validierung der Daten dient:

- **Kein greller Warnbanner:** Der Hinweis wird nicht als gelbe/rote Alarmbox dargestellt, sondern fügt sich harmonisch ins Design ein.

Auf der Anmeldeseite steht das Logo über einem Blatt mit den verfügbaren Anmeldearten.
Nach der Anmeldung zieht der Schlitz das Blatt ein. Bei einem Fehler kommt es mit der Meldung zurück.

# Brand & Logo

![Tax-Tracker Bildmarke](apps/web/src/app/icon.svg)

## Bildmarke (Formblatt mit konzentrischen Steuer-Ecken)

- **Stil:** Flache, einfarbige Silhouette (**keine Verläufe**), inspiriert von klassischen Dokument-Icons (abgeschnittene Ecke rechts oben mit abgesetztem Dreieck) und deutschen Steuerformular-Passermarken (ESt 1 A).
- **Geometrie (`viewBox="0 0 64 64"`):**
  - Dokumentkörper `52×60` (`x: 6..58`, `y: 2..62`, Außenradius `rx = 8`), abgetrennte Ecke oben rechts.
  - **Konzentrische Steuer-Ecken** (oben links, unten links, unten rechts): Inset `4u`, Strichstärke `4u`, Außenradius `r = 4u` exakt konzentrisch zur Dokument-Ecke (`R_doc − Inset`), **innere 90°-Ecke messerscharf**. Bleibt auch bei `16×16px` Favicon-Größe klar lesbar.
  - **Euro-Symbol (`€`):** Zentriert im oberen Feld, gleich lange horizontale Balken (`x: 21.7 → 34.0`) mit engem Paarungsabstand für klare obere/untere Innenräume.
  - **Formular-Zeilen:** Zwei schlanke Linien (`height = 3.2u`, `rx = 0.8u`, Breite `24u` und `16u`) darunter.

## Wortmarke & Lockup

- **Text:** `Tax-Tracker`
- **Schrift:** `Plus Jakarta Sans`, **800 ExtraBold**, `letter-spacing: -0.03em`, `line-height: 1.05`.
- **Farbvarianten:**
  - **Standard (Accent + Primary):** Bildmarke in **Bordeaux-Berry (`#6B143C`)** + Wortmarke in **Midnight Plum (`#220B1E`)** auf hellem Untergrund (`#FAF8FB` / `#FFFFFF`).
  - **Primary Mono:** Bildmarke und Wortmarke einfarbig in **Midnight Plum (`#220B1E`)**.
  - **Inverted:** Bildmarke in `#FFFFFF` (Aussparungen `#220B1E`) + Wortmarke in `#FFFFFF` auf dunklem **Midnight Plum (`#220B1E`)**.

## Assets im Repo

- `apps/web/src/app/icon.svg`: skalierbares SVG-Favicon (Standard)
- `apps/web/src/app/favicon.ico`: Multi-Size-Fallback (`16×16`, `32×32`, `48×48`)
- `apps/web/src/app/apple-icon.png`: iOS Touch Icon (`180×180` auf `#FAF8FB` mit Safe-Area-Padding)
- `apps/web/src/components/tax-tracker-logo.tsx`: `<TaxTrackerMark />` & `<TaxTrackerLogo />`

# Icons

**Lucide** (`lucide-react`)

- ⓘ öffnet die Feldhilfe in der Web-App (`InfoHint`) und in MCP-Karten.
- Bei Jahresfragen erscheint `Undo2` erst nach „Ja“ oder „Nein“. Der Pfeil setzt nur diese Antwort zurück. Die 44 × 44 px rechts neben den Antworten bleiben mit 8 px Abstand reserviert.
- ! kennzeichnet Warnungen und Fehler.

# Typography

**Primary Font (UI & Headlines):** `Plus Jakarta Sans` (Fallback: `system-ui`, `-apple-system`, `sans-serif`)

- Für Headlines, Fließtext, Buttons, Labels und Navigationskomponenten.
- Moderne, geometrische Grotesk mit hoher Lesbarkeit, frischer Tonalität und subtilem Tech-Appeal.

**Monospace & Tabular Data:** `JetBrains Mono` (Fallback: `SF Mono`, `Menlo`, `monospace`)

- Für alle Steuer- und Finanzbeträge (`+ 1.482,50 €`), Pauschalen-Fortschritte, ERiC-Feldkennungen (`E0102102`), Dateinamen (`*.pdf`) und KI/MCP-Agenten-Payloads.
- Verhindert das Verrutschen von Zahlenreihen und unterstreicht die algorithmische Präzision.
