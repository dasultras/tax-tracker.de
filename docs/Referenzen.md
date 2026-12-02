# Referenzen & Inspiration

Sammlung ähnlicher Produkte und Open-Source-Projekte als Nachschlagewerk: wie andere Teams ERiC, ELSTER-XML, Beleg-Workflows, Sicherheit und MCP-Schnittstellen lösen.

---

## JumpLink/steuererklaerung

- **Repo:** <https://github.com/JumpLink/steuererklaerung> (Stand der Analyse: `v0.1.9`, Lizenz: App AGPL-3.0-or-later, `packages/*` LGPL-3.0-or-later)
- **Ansatz:** Local-first Desktop- und CLI-Buchhaltungs-Suite (GNOME/GTK 4 + CLI + lokale Web-UI + MCP-Server) für Freelancer, Kleinunternehmen, GbR und Privatpersonen. Transaktionsgetrieben (Bankbuchungen → Belege → Formulare), **ohne KI-Pflicht** — KI/MCP ist streng optional und standardmäßig read-only.
- **Steuerarten:** EÜR, USt-VA, USt-Jahreserklärung, GewSt 1 A, gesonderte und einheitliche Feststellung, ESt (ESt 1 A, N, SA, AgB, G, VOR, Kind — kein KAP/Krypto-SO).

### Techstack & Aufbau im Überblick

| Bereich             | Lösung bei JumpLink                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Runtime / Build** | `gjsify` (TypeScript → GJS auf Linux, Node auf macOS/Windows)                                                                                                                                                                         |
| **Frontends**       | Ein gemeinsamer Core (`app/src/core/actions`) hinter 4 dünnen Adaptern: CLI (`yargs`), Desktop (GTK 4 + libadwaita + Blueprint), Web-UI (Hono + `@gjsify/adwaita-web` + Vite), MCP-Server (`stdio` + Streamable HTTP auf `127.0.0.1`) |
| **Persistenz**      | Lokales JSON-Manifest (`steuererklaerung.json`), NDJSON-Buchungen + SQLite (`ledger.db`), lokales DMS oder Paperless-ngx                                                                                                              |
| **ERiC-Binding**    | Dual-Runtime in `packages/eric`: `koffi` (Node) + Vala/C-Shim (`libsteuereric.so` + GIR-Typelib via `dlopen`) für GJS                                                                                                                 |
| **Integrationen**   | Qonto API, FinTS/HBCI , CAMT.052/053, Paperless-ngx, PayPal/Amazon-Exporte, IMAP/SMTP, INWX, DIN-5008-PDF + SEPA-QR + ZUGFeRD/XRechnung, BMF-USt-Kurse                                                                   |
| **Packages**        | 8 wiederverwendbare Workspace-Packages (`charts`, `dms`, `eric`, `invoice-pdf`, `kredit`, `paperless`, `shared`, `store`)                                                                                                             |

### Nachschlage-Landkarte (Wo nachgucken?)

| Thema                                | Pfad im JumpLink-Repo                                                                       | Was dort gut gelöst ist                                                                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Abgabe-Sicherheitsleiter**         | `app/src/core/actions/elster/submit.ts`, `snapshots.ts`, `signoffs.ts`                      | Fail-closed Kette: unveränderlicher XML-Snapshot + SHA-Fingerprint → Testversand (`<Testmerker>`) → Fingerprint-gebundene Freigabe → `submitting`-Latch gegen Doppelabgaben bei Absturz + explizites `allowLive: true`                                                            |
| **ERiC Send-Guard**                  | `packages/eric/src/send.ts`                                                                 | Runtime-unabhängige Schutzlogik (`hasTestmerker`, `assertSendAllowed`, `parseTransferticket`, `mapSendResult`) zentral im ERiC-Wrapper                                                                                                                                            |
| **ERiC-Lizenz & Release-Flow**       | `docs/agents/eric.md`, `packages/eric/README.md`, `app/docs/eric-license-considerations.md` | Saubere Trennung: Source-Repo bleibt ERiC-frei; Release-Pipeline zieht slim ERiC 44.3.6.0 aus privatem Repo (`ERIC_DEPLOY_KEY`) + Hersteller-ID als Build-Secret; Flathub ohne ERiC (XML-Export / Bring-your-own-ERiC); explizites Datenschutzschreiben-Ack (§ 5) vor erstem Send |
| **ELSTER-Zeichensatz & ESt-XML**     | `app/src/core/elster/est-xml.ts`                                                            | Transliteration typografischer Zeichen (`–`, `—`, `„`, `“`, `…`, `·`) statt hartem Abbruch bei `ZeichenNichtImZeichensatz`; Rundungsregeln pro Feldtyp                                                                                                                            |
| **MCP Write-Tiers & Session-Backup** | `app/src/frontends/mcp/server.ts`, `app/src/core/actions/assistant/write-tiers.ts`          | Zentrales `readOnlyHint`-Gate (`mcp.allowWrite`), Aufteilung aller Write-Tools in **Tier A** (irreversibel wie Abgabe/Löschen → eigener App-Dialog, nie „immer erlauben“) vs. **Tier B** (Tagesarbeit); automatisches Backup vor erstem Agent-Write (`SessionBackupGate`)         |
| **KI-Audit & zentrale Prompts**      | `docs/agents/ai-enrichment.md`, `app/src/core/lib/prompts.ts`                               | Alle Prompt-Texte an genau einer Stelle; jede KI-Metadaten-Entscheidung schreibt eine einzeilige deutsche Begründung + Modellname nach `ai_note`                                                                                                                                  |
| **Architektur- & Steuer-Gates**      | `docs/agents/check-gates.md`, `docs/references/tax-sources.md`                              | CI-Checks erzwingen Klassifizierung neuer MCP-Write-Tools (`check:assistant-tiers`), KI-freien Fallback (`check:ai`) und UI-Abdeckung neuer Schema-Felder (`check:fields`); jede steuerliche Konstante ist zentral mit Gesetz/BMF-Quelle + Abrufdatum belegt                      |
| **Nachvollziehbarkeit**              | `app/src/core/actions/elster/explain.ts`                                                    | Jede Kennzahl im Formular lässt sich bis auf die zugrunde liegenden Einzelbuchungen aufklappen                                                                                                                                                                                    |
| **E-Rechnungen ohne KI**             | `packages/dms/`                                                                             | ZUGFeRD- und XRechnung-Felder werden deterministisch direkt aus dem XML extrahiert, ohne LLM-Aufruf                                                                                                                                                                               |

### Wo wir bewusst anders vorgehen

- **LLM-first & Web-Service statt Desktop-Buchhaltung:** Bei uns ist der Chat (Claude/ChatGPT über OAuth-MCP) die Primär-Oberfläche für Fakten (`entries`), nicht eine lokale Buchhaltungs-Suite mit Bank-Sync.
- **Datenklassen A/B/C & Schwärzung:** Da Cloud-LLMs direkt gegen unseren MCP-Server sprechen, trennen wir Klasse A (Zertifikat/PIN) und B (Stammdaten, IdNr, StNr, IBAN) hart und verschlüsselt (AES-256-GCM) vom MCP-Kontext und schwärzen ERiC-Fehlermeldungen gegen Profilwerte.
- **Isolierter ERiC-Prozess & RAM-only-Zertifikat:** `apps/eric` kapselt blockierende `bun:ffi`-Calls in einem eigenen Prozess mit serieller Queue; Zertifikate werden per `EricZertifikatOeffnenAusBytes` direkt aus dem RAM geöffnet und Protokoll-PDFs über `pdfCallback` direkt verschlüsselt abgelegt (statt Keystore-Dateipfad + `libsecret`).
- **Arbeitnehmer-Fokus (N, KAP, SO):** Unser Datenmodell ([Datenmodell.md](Datenmodell.md)) ist von Anfang an auf Arbeitnehmer mit Depot (Anlage KAP, Günstigerprüfung, Verlusttöpfe) und Krypto (Anlage SO § 23 / § 22 Nr. 3) ausgelegt.
