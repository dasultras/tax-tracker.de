# Datenmodell

Kompakte Datengrundlage für **Tax-Tracker** (Einkommensteuer für Arbeitnehmer mit Depot und Krypto, VZ 2022–2026; Anlagen **ESt 1 A, N, KAP, SO, SA, VOR, Sonstiges, Mob**). **Live gegen `libericapi.so` (ERiC 44.3.6.0) für `ESt_2022`–`ESt_2025` mit `ERIC_OK` (0 Fehler, 0 Hinweise) sowie gegen `Dokumentation.zip` (`Datenartversionmatrix.ods`, `Entwicklerhandbuch`, `Jahresdokumentation_E10_2022…2025.ods`, `API-Rueckgabe-Schemata`) verifiziert.** Baut auf [Steuererklärung.md](Elster/Steuererklärung.md), [ERiC.md](Elster/ERiC.md) und [KI Interface.md](KI%20Interface.md) auf.

> **Grundprinzipien:**
> 1. **Keine Vordruckzeilen in App oder DB.** Anker sind semantische Schlüssel + Code-Mapping auf ERiC-Feldkennungen und XML-Pfade je Jahr.
> 2. **Nichts Ableitbares speichern.** Status, Pflicht/Antrag, Frist, Pauschalen, AfA-Folgejahre, `Rel_Wechs`-Monate und Mobilitätsprämie rechnet der Server deterministisch.
> 3. **Datenklassen hart trennen.** Klasse A und B liegen verschlüsselt in eigenen Tabellen bzw. verschlüsselt in S3 — MCP sieht nur Klasse C und `filled`-Flags.
> 4. **Ein Fakten-Register.** Alle Jahres-Fakten laufen atomar durch `entries` mit Zod-`discriminatedUnion` im `payload`; `entries.titel` liefert die Bezeichnung für Einzelzeilen.

---

## 1. Datenklassen & Sicherheitsgrenzen

| Klasse | Inhalt | Ablage & Verschlüsselung | Sichtbarkeit MCP / KI |
| --- | --- | --- | --- |
| **A** | ELSTER-Zertifikat (`.pfx`), PIN | `certificates.pfx_enc` (AES-256-GCM mit `CERT_KEY`, idealerweise nur im `apps/eric`-Container). **PIN nie gespeichert** (ASCII ohne Sonder-/Steuerzeichen, nur transient im RAM bei Upload & Senden). ERiC öffnet direkt aus RAM (`EricZertifikatOeffnenAusBytes`) — keine Datei auf Platte | **Nie.** Metadaten (`label`, `valid_until`, `test`) nur in der Web-App |
| **B** | Identität, Adresse, `stnr13`, `bufa`, Bank, Religion, Adressen der Tätigkeitsstätten, Vorsatz-Absender, `Subjekt/CN` (nie speichern), `Ordnungsbegriff`, B-Belege (LStB, Bescheid, Protokoll) | `profiles.data_enc` + B-Objekte in Garage-S3 mit derselben `seal()`/`open()`-Funktion (`node:crypto`, AES-256-GCM, `DATA_KEY`). Protokoll-PDF kommt via `pdfCallback` direkt aus dem RAM in `seal()` → S3 | Nur Projektion `{ filled: Record<key, boolean>, staetten: [{ id, label }] }`. Kein Klartext |
| **C** | Veranlagungsjahre, Anträge, Fakten (`entries`), Beleg-Metadaten, geschwärzte Prüfmeldungen | SQLite (`tax_years`, `documents`, `entries`, `submissions`) | Vollzugriff im Scope des eingeloggten Users |

**Defense-in-Depth gegen B-Leaks:**
- Jeder ERiC-Meldungstext wird vor Speicherung und Rückgabe über `trace` (B-Ziel oder `null` → Standardtext je `fehlerId`) **und** per `replaceAll` gegen alle String-Werte des Profils bereinigt.
- Pflicht-Test: Fixture-Profil anlegen, jedes MCP-Tool aufrufen und prüfen, dass kein Profil-Wert in der Antwort vorkommt.
- B-Routen und Zertifikats-Upload akzeptieren ausschließlich Web-App-Sessions, keine MCP-OAuth-Tokens.

---

## 2. SQLite-Tabellen (Drizzle in `packages/shared`)

Sechs eigene Tabellen (neben `better-auth`). Konventionen: IDs als `TEXT` (zufällige UUID), Geldbeträge als `INTEGER` in Cent (immer im `payload`, nie doppelt), Datumsangaben als ISO-`TEXT` (`YYYY-MM-DD`; im ERiC-XML `TT.MM.JJJJ`), `JSON` als `TEXT CHECK (json_valid(...))` mit Zod-Validierung an der Grenze. Alle XML-Textfelder werden in Zod per `.trim()`, ohne Zeilenumbrüche und auf ISO-8859-15 (keine 4-Byte-UTF-8-Emojis → sonst hartes `ERIC_IO_UNGUELTIGE_UTF8_SEQUENZ`) validiert.

| Tabelle | Kl. | Kernspalten | Schlüssel / Integrität |
| --- | --- | --- | --- |
| `certificates` | **A** | `id`, `user_id`, `label`, `test` (`BOOL`, aus `Testzertifikat === 'true'`), `valid_until` (früheres `GueltigBis` aus Signatur-/Verschlüsselungsblock, `YYYYMMDDhhmmssZ`), `pfx_enc` (`BLOB`), `created_at` | PK `id`, FK `user_id` CASCADE. Beim Upload ablehnen, wenn `TokenTyp !== 'Software'` oder `Registrierertyp === 'Organisation'` (`Subjekt/CN` nie speichern) |
| `profiles` | **B** | `user_id`, `data_enc` (`BLOB`, `ProfileSchema`), `updated_at` | PK `user_id`, FK `user_id` CASCADE |
| `tax_years` | **C** | `id`, `user_id`, `jahr` (`INT`, per Zod gegen `JAHRESWERTE` geprüft), `angaben` (`JSON`, `YearAngabenSchema`), `created_at` | PK `id`, UQ(`user_id`, `jahr`) |
| `documents` | **C** *(Datei ggf. B)* | `id`, `user_id`, `s3_key`, `sha256`, `mime`, `size`, `filename`, `klasse` (`B\|C`), `via`, `created_at` | PK `id`, UQ(`s3_key`), UQ(`user_id`, `sha256`) |
| `entries` | **C** | `id`, `tax_year_id`, `kind`, `titel` (≤ 999 Zeichen, ISO-8859-15, getrimmt — dient direkt als Einzelzeilen-Bezeichnung), `datum` (`NULL`, § 11), `payload` (`JSON`), `herkunft` (`beleg\|nutzer\|geschaetzt`), `via` (OAuth-`client_id` / `web`), `document_id` (`NULL`), `idempotency_key` (`NULL`), `created_at`, `updated_at` | PK `id`, FK `tax_year_id` CASCADE, FK `document_id` → `documents(id)` (Default `NO ACTION`, Owner-Check `documents.user_id === tax_years.user_id` in Fachlogik), UQ(`tax_year_id`, `idempotency_key`), IX(`tax_year_id`, `kind`) |
| `submissions` | **C** *(geschwärzt)* | `id`, `tax_year_id`, `mode` (`validiere\|sende\|sende_test`), `datenart`, `eingaben_sha256`, `ticket` (32-stellige Hex-UUID = `NutzdatenTicket`), `eric_code`, `meldungen` (`JSON`), `telenummer` (`NULL`, aus `<Erfolg><Telenummer>`), `transferticket` (`NULL`, aus `EricGetErrormessagesFromXMLAnswer`), `protokoll_document_id` (`NULL`), `created_at` | PK `id`, FK `tax_year_id` **`ON DELETE RESTRICT`** |

**Kernregeln:**
- **Read-only nach echtem Senden:** Sobald für ein Jahr eine gültige `submissions`-Zeile mit `mode = 'sende'` existiert (`eric_code ∈ {ERIC_OK, ERIC_GLOBAL_HINWEISE}` — **nie** aus vorhandenem `transferticket` ableiten, da ELSTER auch bei Ablehnung ein TransferTicket vergibt), lehnt die Fachlogik jede Änderung an `tax_years`/`entries` sowie das Löschen des Jahres ab. `ON DELETE RESTRICT` schützt Transferticket und Fristnachweis auf DB-Ebene. Testläufe (`mode = 'sende_test'`) sperren nicht; Testzertifikate (`certificates.test = true`) dürfen nur mit `sende_test` verwendet werden. Rohes `serverantwort`-XML und `Ordnungsbegriff` werden nie in Klasse C gespeichert.
- **Abgeleiteter Status (nicht gespeichert):** `uebermittelt` (gültige `sende`-Zeile existiert) → `geprueft` (jüngste gültige `validiere`-Zeile hat denselben `eingaben_sha256`) → `entwurf`.
- **Gültigkeit einer Prüfung (nicht gespeichert):** `valid = fehler.length === 0 && eric_code ∈ {ERIC_OK, ERIC_GLOBAL_HINWEISE}` — **nicht** `VorgangResult.ok`.
- **Idempotenz:** Gleicher `idempotency_key` mit gleichem Payload liefert die bestehende Zeile, mit anderem Payload `409 Conflict`. Ein wiederholter Dokument-Upload (`sha256`-Treffer) liefert bereits verknüpfte `entries` mit.

---

## 3. Vollständige Daten- & Feldlandkarte

Alle Anker für VZ 2022–2025 sind **live gegen `libericapi.so` (`ERIC_OK`) und das ERiC-44.3.6.0-Schema verifiziert**.
Formate im XML: `INT` = ganze Euro (`INT±` mit Vorzeichen, `INT≥0`, `INT>0` verbietet `0`), `CENT` = `\d{1,12},\d{2}` mit **Komma**, `DATUM` = `TT.MM.JJJJ`, `ZR` = `TT.MM-TT.MM`, `X` = `"X"` (`JaX`), `1` = `"1"` (`Ja1`), `JN` = `"1"|"2"` (`JaNein12`), `TXT(n)` = ISO-8859-15 bis `n` Zeichen.

**Geld-, Summen- & Rundungsregel:** Fast alle ELSTER-Felder erwarten **ganze Euro** (`INT`); Cent (`CENT`) verlangen nur LStB-Einzelzeilen, LSt/Soli/KiSt-Summen, KAP-Steuern und SA-KiSt-Einzelzeilen. **Jeder `Einz`-Block erfordert seine `Sum` und umgekehrt.** Ganzzahl-Summen müssen exakt zur Summe der gerundeten Einzelzeilen passen (`±1 €` nur bei Cent→Euro-Summen `E0107601` und `E0200201`); bei Wert `0` Element weglassen.

### 3.1 Stammdaten & Vorsatz (`profiles.data_enc`, Klasse B, 1× je User)

| Schlüssel | Kard. | ERiC-Anker & Pfad (live verifiziert) | Format / Prüfung |
| --- | --- | --- | --- |
| `person.idnr` | 0..1 | **`E10/Vorsatz/ID`** *(NICHT `E0100081` — ERiC kopiert `Vorsatz/ID` intern nach `E0100081`; direktes Setzen von `E0100081` bricht mit `UNERWARTETE_ELEMENTE` ab!)* | `\d{11}`; `pruefeIdNr` (`basis.test_id_erlaubt = "ja"` wirkt nur für `pruefeIdNr`, bei `bearbeiteVorgang` schaltet erst `Testmerker` die Test-IdNr frei) |
| `person.{name,vorname,titel?,geburtsdatum}` | 1 | `ESt1A/Allg/A`: `E0100201`, `E0100301`, `E0101004`, `E0100401` | `TXT(25)`, `DATUM` |
| `adresse.{strasse,hausnr,hausnr_zusatz?,ergaenzung?,plz?,plz_ausland?,ort,staat?}` | 1 | `ESt1A/Allg/A`: `E0101104`, `E0101206`, `E0101207`, `E0101301`, `E0100601`, `E0101405`, `E0100602`, `E0101403` | Straße/Ergänzung ≤ 25; **Hausnr nur Ziffern ≤ 4 (`[0-9]{1,4}`)**, Zusatz ≤ 6; PLZ `0[1-9]\d{3}\|[1-9]\d{4}`, Ausland ≤ 12; Ort ≤ 20 (2022/23) / ≤ 25 (ab 2024) |
| `telefon?` | 0..1 | `ESt1A/Allg/E0100008` *(direkt unter `Allg`)* | `TXT(25)`, freiwillig |
| `bufa` | 1 | `NutzdatenHeader/Empfaenger@F` | 4-stellig (`10xx…92xx`, NRW `51…56xx`); Pflicht (ungültige BuFa = Schemafehler → vorab per `EricPruefeBuFaNummer` prüfen). Auswahl über `EricHoleFinanzamtLandNummern` → `EricHoleFinanzaemter` (NRW-Landnummern: `51`, `52`, `53` — nicht `05`!). **Invariante:** mit `stnr13` muss `bufa === stnr13.slice(0, 4)` gelten (`10010`) |
| `stnr13?` | 0..1 | `E10/Vorsatz/StNr` | `([0-9]{4})0[0-9]{8}`; optional für Erstabgeber: `OrdNrArt = stnr13 ? 'S' : 'O'` (bei `O` ohne `StNr` und ohne `Ordnungsbegriff` → live `ERIC_OK` 2022–2025; UI-Dialog „ich habe noch keine Steuernummer“ Pflicht). Bescheidformat + `bufa` → `EricMakeElsterStnr` (prüft Ergebnis selbst) |
| `Vorsatz` (abgeleitet) | 1 | `E10/Vorsatz` *(letztes Kind von `E10`)* | Pflicht: `Unterfallart=10`, `Vorgang=01`, `Zeitraum=JJJJ`, `OrdNrArt=S\|O`, `AbsName`(≤45), `AbsStr`(≤30), `AbsOrt`(≤29), `Copyright`(≤50), `Rueckuebermittlung/Bescheid=2` (Element `JaNein12`). Optional: `AbsPlz`(5), `ID`. `Ordnungsbegriff`/`TeleNummer`/`Bundesfinanzamtsnummer` nie selbst setzen. `Abs*` im `trace` als Klasse B führen |
| `fa_bisher_by_year` | 0..n | `ESt1A/Finanzamt/E0100006` | `Record<number, string>`, `TXT(999)`, nur im Umzugsjahr |
| `bank.{iban?,iban_ausland?,bic?,inhaber?,keine}` | 1 | `ESt1A/Allg/BV`: `E0102102`/`E0102603`, `E0102201`, `Kto_Inh/E0101601`(`X`)/`E0101602`(≤25), `E0102002`(`X`) | IBAN 5–34 (`pruefeIBAN`), `pruefeBIC`; In-/Ausland nach Ländercode |
| `religion[]` = `{ ab, code }` | n | `Allg/A/E0100402` **oder** `ESt1A/Rel_Wechs` (`Person` + alle 12 Monate `E0100410`–`E0100421`, 2022–2025) + `E0101105` *(Pflicht bei Wechsel ab 2024)* | Live bestätigt: `E0100402` und `Rel_Wechs` schließen sich in allen Jahren 2022–2025 aus (`3614`). Änderungsart (`1`/`2`/`3`) aus Code-Wechsel abgeleitet; NRW-Monatsregel aus `bufa`-Präfix `5` |
| `staetten[]` = `{ id, label, plz, ort, strasse }` | n | `N/Wk/EP/Erste_Taetig/E0203501` (`TXT(999)`) | MCP sieht nur `{ id, label }`; `n.wege` referenziert `staette_id` |

### 3.2 Veranlagungsjahr (`tax_years.angaben`, Klasse C, 1× je User × Jahr)

| Schlüssel | ERiC-Anker & Pfad (live verifiziert) | Format / Regel |
| --- | --- | --- |
| `beruf` | `ESt1A/Allg/A/E0100403` | `TXT(25)`, aus Vorjahr vorbelegbar |
| `antraege.{spar_zulage?,kist_kap?,verlustfeststellung?}` | `ESt1A/Art_Erkl`: `E0100002`, `E0100009`, `E0100003` | **`X`** (`E0100001` immer implizit **`X`**). Ab `n.wege.km >= 21` setzt der Mapper gekoppelt: `E0100302` (`X`) + `Mob/Antr/E0420401` (`1`) + `Mob/Ang` (+`Person`, **`E0420501=1` und `E0420601=2`** — sonst `100420015`/`101100180`) |
| `elstam_freibetrag` (bool) | – *(nur Pflichtprüfung)* | § 46 Abs. 2 Nr. 4 EStG → Pflichtveranlagung |
| `ergaenzend` (`keine\|nicht_erklaerbar\|abweichend\|vertieft\|mehrere`) + `ergaenzend_text?` | `ESt1A/Erg_Ang`: `E0109814`, `E0109815` | `E0109814`: `1` (≤2024) / Enum `1`–`4` (2025); `E0109815`: `TXT(999)` |
| `belege_nachgereicht` (bool) | `ESt1A/Belege/E0100012` | **`X`** |
| `kap.{guenstiger,ueberpruefung}` | `KAP/Ant`: `E1900401`, `E1900501` | `1` (Default `guenstiger: true` bei niedrigem Grenzsteuersatz) |
| `verlust.{vortrag_festgestellt,verzicht_ruecktrag_gesamt,verzicht_ruecktrag_so22,verzicht_ruecktrag_so23}` | `Sonst/Verl_Abz`: `Vortrag/E0190701` (+`Person`), `Ruecktrag/E0190802`; `SO/Leist/Verl_Abz/E0301514`; `SO/Priv_VA_G/Begr_V_Rue/E0305209` | `1`; `E0190701` = Tatsachenangabe „zum 31.12. VZ-1 festgestellt“; Rücktragsverzicht in `Sonst` (VZ-1/VZ-2) und in `SO` getrennt steuerbar |

**Abgeleitet pro Jahr (nicht gespeichert):** Pflicht- vs. Antragsveranlagung (§ 46 Abs. 2 EStG — u. a. `lstb.steuerklasse === 6`, `elstam_freibetrag`, `est1a.lohnersatz > 410 €`, `kap.ohne_abzug` nach § 32d Abs. 3 S. 3, `verlust.vortrag_festgestellt` nach § 56 S. 2 EStDV), Frist (§ 149 / §§ 169–171 AO) und VaSt-eDaten-Fenster (4 Jahre, ab Ende Februar).

### 3.3 Fakten (`entries`, Klasse C, n× je Jahr)

Die Anlage leitet sich aus `kind` ab. Alle Geldfelder enden auf `_cent` (`z.int().nonnegative()`). Bei Einzelzeilen dient `entries.titel` direkt als XML-Bezeichnungstext.

| `kind` | `payload` (Zod `strictObject`) | Anlage → ERiC-Anker & Format (live verifiziert) | Berechnung / Fachregel |
| --- | --- | --- | --- |
| `lstb` | `{ arbeitgeber_label, steuerklasse: 1..6, brutto_cent, lohnsteuer_cent, soli_cent, kist_cent, rv_an_cent, rv_ag_cent, kv_an_cent, pv_an_cent, av_an_cent, ag_fahrt_stfrei_cent?, ag_fahrt_pausch_cent?, kv_zuschuss_24a_cent?, kv_zuschuss_24b_cent?, kv_zuschuss_24c_cent? }` | **N** `LStB_1_5_Einz` (×99 `E0200204/0304/0404/0504` `CENT`) + `_Sum` (`E0200002` Pflicht sobald `LStB_1_5` existiert, `E0200201` `INT±`, `E0200301/0401/0501` `CENT`); StKl 6 `LStB_6_Einz`/`_Sum` (`E0200202…` / `E0200203…`); Fahrt-Ersatz `E0204103`/`E0203901` (`INT≥0`). **VOR** `E2000401`/`0801`/`1203`/`1505`/`4403` + Zuschuss `E2003705/3807/3907` (`INT`). **SA** `E0108003`/`04` (`CENT`) + Sum `E0107601` (`INT≥0`) | `steuerklasse === 6` wählt `LStB_6` & löst Pflichtveranlagung aus (bei mehreren `LStB_1_5` Steuerklasse der Haupt-LStB in `E0200002`). `kist_cent` fließt automatisch in SA (verhindert Hinweis `101180001`). AG-/AN-Anteile getrennt halten (Midijob) |
| `est1a.lohnersatz` | `{ betrag_cent, ausland: bool }` | **ESt 1 A** `Eink_Ers` (+`Person`): Inl `Einz` ×20 `E0104110`+`E0104113` (`INT±`), Sum `E0104801`; Ausl `E0103906`+`E0103907`, Sum `E0103910` | nur Leistungen außerhalb Anlage N; > 410 € → Pflichtveranlagung |
| `n.wege` | `{ staette_id, von, bis, tage, km, km_pkw, km_sammel, km_oepnv, oepnv_kosten_cent?, ziel?: 1\|2 }` | **N** `Wk/EP/Erste_Taetig` (×50 → ×99 ab 2024): `E0203003` *(ab 2023; 2022 Sammelpunkt `Sammelp`)*, `E0203501`, `E0203101` (`ZR`), `E0203503`/`04` (`INT>0`), `E0203505`/`3510`/`3506`/`3611` (`INT≥0`) | **Rohwerte ins XML.** Server prüft `km_pkw + km_sammel + km_oepnv === km`. Vorschau: Staffel `JAHRESWERTE[jahr]`; 4.500-€-Deckel nur für Nicht-Pkw; ÖPNV-Vergleich; ab 21 km → Mob-Antrag + Vorschau (14 %, ab 10 €) |
| `n.homeoffice` | `{ tage, kein_anderer_arbeitsplatz?: bool }` | **N** `Wk/Homeoffice`: `E0204507` (`TAGE`); ab 2023 zusätzlich `E0206206` (`TAGE`, kein anderer Arbeitsplatz) | **Rohwert ins XML.** Vorschau: 2022 `min(tage, 120) × 5 €`, ab 2023 `min(tage, 210) × 6 €`. Server prüft `tage ≤ 120` (2022) und `tage_wege + tage_ho ≤ Kalendertage` (bei `E0204507`) |
| `n.arbeitsmittel` | `{ betrag_cent, ust_pct: 19\|7\|0, beruflicher_anteil_pct: 100, ist_computer?: bool, nutzungsdauer_jahre?: int }` | **N** `Wk/Arbeitsmittel/Einz` (×99): `E0204401` (Text aus `titel`) + `E0204402` (`INT±`); Sum `E0204403` | **`datum` Pflicht.** Netto-GWG (`≤ 800 €`) oder `ist_computer` (1 J., BMF 22.02.2022) → Sofortabzug; sonst lineare AfA monatsgenau (§ 7 Abs. 1 S. 4) über **alle** Jahre des Users (Jahresrate in `E0204402`) |
| `n.berufsverband` | `{ betrag_cent, gewerkschaft: bool }` | **N** `Wk/Berufsverb/Einz` (×99): `E0204001` (Text) + `E0204003` (`INT±`); Sum `E0204002` | `gewerkschaft: true` wirkt ab VZ 2026 zusätzlich zum AN-Pauschbetrag (§ 9a S. 3 EStG; 2026-Kennung ⚠️) |
| `n.fortbildung` | `{ betrag_cent, zuschuss_cent?: int }` | **N** `Wk/Fortb/Einz` (×99): `E0204804` (Text) + `E0204808` (`INT±`); Sum `E0204812` | Studien-/Fortbildungskosten minus zweckgebundener Zuschuss |
| `n.reise` | `{ tage, uebernachtung_cent?, reisenebenkosten_cent?, erstattung_cent?, firmenwagen?: bool }` + genau eins von `{ km_gefahren, fahrzeug: 'pkw'\|'sonst_motor' }` **oder** `{ fahrtkosten_cent }` | **N** `Wk/AWT`: `E0204901` (`JN`), `Fahrt` (`E0205003`/`04`), `Uebernacht` (`E0206301`/`02`), `Reisenebenk` (`E0206402`/`06`) ×99 (`INT≥0`), Sum `E0205518`, Ersatz `E0205608` | **Kein km-Feld im XML:** Server rechnet km × 0,30 € (Pkw) / 0,20 € (sonst. Kfz) in den Betrag und schreibt den Rechenweg in `E0205003` |
| `n.verpflegung` | `{ tage_8h, tage_anab, tage_24h, kuerzung_cent?, erstattung_cent? }` | **N** `Wk/VMA/Inl`: `E0205201`, `E0205302`, `E0205409` (`TAGE`), Kürzung `E0205508` (`INT≥0`), Ersatz `VMA_Ersatz/E0205108` *(2022 + `E0206303`)* | 14 € (>8 h & An-/Abreise) / 28 € (24 h) minus Mahlzeitenkürzung & AG-Erstattung |
| `n.sonstige` | `{ betrag_cent, art: 'kontofuehrung'\|'bewerbung'\|'umzug'\|'sonstige' }` | **N** `Wk/Weitere_Wk/Sonst` (×99): `E0205405` (Text) + `E0205406` (`INT±`); Sum `E0204803` | `E0224701` gehört zu Anlage `N_GRE` (nicht verwenden) |
| `kap.bescheinigung` | `{ institut_label, ertraege_cent, aktien_gewinn_cent, verlustbescheinigung_aktien_cent, verlustbescheinigung_sonst_cent, sparer_pb_cent, kapest_cent, soli_cent, kist_cent, ausl_st_angerechnet_cent?, ausl_st_offen_cent? }` | **KAP** *(1× je Person, wird über Banken summiert)*: `E1900701`/`0901`/`1201`/`1301` (`INT≥0`), `Sp_PB` `E1901401`/`02` (`INT≥0` ≤4 Stellen), Steuern `E1904701`/`4901`/`4801` (`CENT`), ausl. St. `E1905001`/`5101` (`CENT±`) | Verlusttöpfe § 20 Abs. 6 getrennt; nur mit Verlustbescheinigung (§ 43a Abs. 3 S. 4). Warnung bei `Σ sparer_pb > SPB` (801 € / 1.000 €) oder `Sp_PB > Erträge` (`101900037` ab 2025) |
| `kap.ohne_abzug` | `{ quelle_label, inland: bool, ertraege_cent, aktien_gewinn_cent?, verlust_sonst_cent?, verlust_aktien_cent?, ausl_st_offen_cent? }` | **KAP** `KapErt_kein_inl_StAbz`: `E1901501` (inl.) / `E1901702` (ausl., `INT±`), davon `E1901701`/`1802`/`1903` (`INT≥0`); ausl. St. summiert mit `kap.bescheinigung` in `St_Abz_Betr_Inl_u_Inv_Ert/E1905101` | Mehrere Einträge je Person summieren (max. 1 Kontext). Auslandszinsen (z. B. Revolut/Binance) → Pflichtveranlagung (§ 32d Abs. 3 S. 3) |
| `so.veraeusserung` | `{ asset, plattform, angeschafft_am, veraeussert_am, erloes_cent, anschaffung_cent, wk_cent }` | **SO** `Priv_VA_G` (+`Person`): **2022** `And_WG/Einz` ×99 (`E0307101`…`E0307701` `INT±`); **2023–25** `Virt_Waehr` (`E0304144`=`1` + `Einz` ×99 `E0304260`/`4309`/`4310`/`4403`/`4506`/`4605`/`4703`) | **`angeschafft_am` Pflicht** (>1 J. abgelehnt). `E0304703 = Erlös − AK − WK` Pflicht (`101300059`/`60`). Freigrenze § 23 (600 € / 1.000 €) über alle Plattformen; Verluste immer ins XML. Keine Summenzeile → bei >99 Verkäufen verdichten (`plattform` im Text) |
| `so.leistung` | `{ betrag_cent, art: 'staking'\|'lending'\|'airdrop'\|'sonstige', wk_cent?: int }` | **SO** `Leist`: **2022** `Einz` **×15** (`E0305103`/`04`); **2023–25** `Leist_virt_Waehr` (`E0301006`=`1` + `Einz_virt_Waehr` ×99 `E0301118`/`21`); Sum `E0305101`, WK `E0305201` (`INT>0`), `E0305301` | `E0305301 = E0305101 − E0305201` Pflicht (`101300024`). Freigrenze § 22 Nr. 3 (256 €), getrennt von § 23; WK über alle Einträge summieren (bei 0 weglassen) |
| `sa.kirchensteuer` | `{ betrag_cent, richtung: 'gezahlt'\|'erstattet' }` | **SA** `KiSt/Gezahlt` ×99 `E0108003`/`04` (`CENT`) + Sum `E0107601` (`INT≥0`); `KiSt/Erstattet/E0107602` (`INT≥0`, 1×) | **Nur Beträge außerhalb einer LStB** (Doppelzähl-Hinweis in `berechne()`). Erstattungsüberhang § 10 Abs. 4b S. 3 beachten |
| `sa.spende` | `{ betrag_cent, empfaenger_art: 'gemeinnuetzig'\|'partei' }` | **SA** `Zuw/Sp_MB`: gemeinn. `E0108102`/`03`/`04`, Sum `E0108105`/`06`; Partei `E0108716`/`17`/`18`, Sum `E0108701`/`02` (×99, `INT>0`) | Summenpfad wechselt 2022 (`Sum/`) → ab 2023 (`Sum_Best/` + `Sum_Betr_FA/`) |
| `vor.kv_meldung` | `{ kv_basis_cent, ohne_krankengeld_cent?, pv_cent, erstattet_cent?, zuschuss_cent?, wahl_cent? }` | **VOR** `Beitr_g_KV_PV_Inl/And_Pers`: `E2001805`, `E2002005`, `E2002105`, `E2002207`, `E2002302`, `E2002402`, `E2002206` (`INT`) | Kassenmeldung (4-%-Abschlag); Doppelzähl-Hinweis gegen `lstb.kv_an_cent` |
| `vor.versicherung` | `{ betrag_cent, art: 'bu'\|'unfall_haftpflicht_risiko' }` | **VOR** `Weit_Sons_VorAW/A_B_LP`: `ErwU_BU_Vers` (`E2001501`/`02`/`03`) bzw. `U_HP_Ris_Vers` (`E2001801`/`02`/`03`, ×50 → ×99 ab 2024, `INT`) | Vorschau gegen 1.900-€-Höchstbetrag (§ 10 Abs. 4 EStG) |
| `offen` | `{ betrag_cent? }` | – *(nicht übermittelt)* | erscheint als Prüfhinweis „ohne Zuordnung“ |

### 3.4 Code-Tabellen (nicht in SQLite)

Liegen typisiert in `packages/shared/src/steuer/`:
- **`JAHRESWERTE[jahr]`** (aus [jahreswerte.md](../.agents/skills/steuerberater/references/jahreswerte.md)): Grundfreibetrag, AN-Pauschbetrag, Entfernungspauschale-Staffel, Homeoffice-Satz/Deckel, Sparer-Pauschbetrag, Freigrenzen § 23 / § 22 Nr. 3, GWG-Netto-Grenze, Vorsorge-Prozentsätze, Fristen.
- **`FELDER`**: semantischer Schlüssel → `{ klasse, anlage, label, xmlPfad (mit ab/bis Jahr), kennung (mit ab/bis Jahr), format: 'int'|'cent'|'datum'|'zr'|'enum'|'flagX'|'flag1'|'jn12'|'text' }`. Root `<E10 version="{VZ}">` mit Namespace `http://finkonsens.de/elster/elstererklaerung/est/e10/v{VZ}`, Pflichtkind `Person = PersonA` in personenbezogenen Anlagen, `Vorsatz` als letztes Kind.
- **`DATENART[jahr]`**: `ESt_${jahr}` für 2021–2025 (`Datenartversionmatrix.ods` & Plugins `libcheckESt_2015`–`_2025` bestätigt; `ESt_2026` → `ERIC_GLOBAL_DATENARTVERSION_UNBEKANNT`, und Vorsatz-Regel `109000009` sperrt ohnehin vor dem 01.01. des Folgejahrs → Validieren/Senden für 2026 sperren).

---

## 4. Abgleich gegen den ERiC-Client (`packages/eric`)

1. **Zweistufige Pipeline & Server-Plausibilitäten:**
   - `berechne(jahr, profile, year, entries, allArbeitsmittel)` → `{ eingaben, vorschau, hinweise }`. Prüft gezielt die 6 Regeln, die ERiC **nicht** abfängt: `tage_wege + tage_ho > Kalendertage`, km-Aufteilung ≠ `km`, Homeoffice 2022 > 120 Tage, Steuerklasse 3/4 bei Ledigen, Religion `11` mit LStB-KiSt, `E1905101 > 25 %` der Kapitalerträge.
   - `buildEst(jahr, eingaben, ticket, mode)` → `{ xml, trace }`. `TransferHeader` per `EricCreateTH()` bauen (`Vorgang=send-Auth`, `HerstellerID`, `Testmerker=700000004` nur bei `sende_test`; `EricCreateTH` setzt fest `TH/Empfaenger@L = CS`, `bufa` steht in `NDH/Empfaenger@F`). XSD-`sequence`-Reihenfolge folgt `FELDER`; `trace` mappt jeden vollen `Feldidentifikator`-Pfad inkl. `[n]` auf `{ entryIds } | { profile: key } | { angabe: key } | null` (`[0]` als Fallback auf `feldkennung`).
2. **Prozess, Einstellungen & `eric.log` (`apps/eric`):**
   - Eine langlebige Singlethread-Instanz (`getEric`) mit serieller Queue und privatem Temp-Log-Verzeichnis (`mkdtemp`, Löschen bei `close()` — `EricInitialisiere` schreibt vor Callback-Registrierung 19 unkritische Init-Zeilen ohne Steuerdaten).
   - Direkt nach `EricInitialisiere`: `EricRegistriereLogCallback(cb, 0, null)` mit **`threadsafe: false`** (Default! Mit `threadsafe: true` ist der C-Pointer bei Auslieferung bereits freigegeben → Müll-Bytes; vor `EricBeende` mit `NULL` abmelden), `validieren.fehler_max = "1000"` und `validieren.hinweise_max = "1000"` (Default 20 kappt Meldungen!), sowie `basis.test_id_erlaubt = "ja"` im Testmodus (nur für `pruefeIdNr`).
   - Der Log-Callback erhält die Steuernummer im Klartext → nur verwerfen oder ERROR-Zeilen geschwärzt im RAM halten.
3. **Prüf- & Sendestatus:** `bearbeiteVorgang(xml, DATENART[jahr], flags, druck, crypto)`:
   - `ERIC_OK` / `ERIC_GLOBAL_HINWEISE` mit `fehler.length === 0` → gültig (`VorgangResult.ok` ist bei Hinweisen `false`, daher immer `code` auswerten).
   - `ERIC_GLOBAL_PRUEF_FEHLER` → Fachfehler aus `rueckgabe`.
   - `ERIC_TRANSFER_ERR_XML_THEADER` / `…_NHEADER` → Serverablehnung: `EricGetErrormessagesFromXMLAnswer(serverantwort, ...)` ohne Zeilenumbrüche aufrufen. Bei `THEADER` sind `rueckgabe` und `ndhXml` leer und die Details stehen nur in `rcTH`/`textTH` (z. B. `601015001` = Config-Fehler, kein Nutzerfehler); ein `transferticket` wird auch bei Ablehnung geliefert, `pdfCallback` feuert dabei nicht.
   - Alles andere (`SCHEMA_VALIDIERUNGSFEHLER`, `UNERWARTETE_ELEMENTE`, `UNGUELTIGE_UTF8_SEQUENZ`, `TESTHERSTELLERID_GESPERRT` — `rueckgabe` ist dann leer, Details stehen nur im Log) → geschwärzt loggen + Server-/Config-Fehler (500).
4. **Rückmapping & Schwärzung (`parse.ts`):** `vordruckZeilennummer` als `string` (`\d{1,15}[a-z]?`, z. B. `"26a"` in KAP 2025); `telenummer` aus `<Erfolg><Telenummer>`. Meldungen über vollen `feldidentifikator` gegen `trace` auflösen (Fallback `feldkennung`, dann `fehlerId` für `Vorsatz/StNr`). Bei B-Zielen oder `ref === null` den ERiC-`text` verwerfen (Standardtext je `fehlerId` + `vordruckZeilennummer`) und zusätzlich per `replaceAll` gegen alle Profil-Strings bereinigen. Rohes `rueckgabe`- und `serverantwort`-XML nie speichern.
5. **Formale Einzelprüfungen:** `pruefeIdNr`, `pruefeIBAN`, `pruefeBIC`, `pruefeBuFaNummer` laufen beim Schreiben von `profiles` (nur Web-App). `makeElsterSteuernummer` validiert das Ergebnis selbst (kein zusätzliches `pruefeSteuernummer`) und gibt im Fehlerfall keinen Puffertext nach außen.
6. **Zertifikat & Protokoll komplett im RAM (`SENDE | DRUCKE`, x86_64-Structs live bestätigt):**
   - Offline-Vorschau ohne Zertifikat: `VALIDIERE | DRUCKE` mit `eric_druck_parameter_t` (48 B, `version: 4`, `vorschau: 1`, `pdfCallback` mit `threadsafe: false` + `toArrayBuffer().slice()`) liefert das `%PDF-` synchron im RAM (`bezeichner = NutzdatenTicket`).
   - Upload: `EricZertifikatOeffnenAusBytes` (prüft PIN) → `EricHoleZertifikatEigenschaften` (braucht PIN erneut; `TokenTyp === 'Software'`, `Registrierertyp !== 'Organisation'`, `valid_until`, `test`) → `EricCloseHandleToCertificate` im `finally`, PIN verwerfen.
   - Senden: `EricZertifikatOeffnenAusBytes` → `EricBearbeiteVorgang(VALIDIERE | SENDE | DRUCKE, druck{version:4, vorschau:0, pdfCallback}, crypto{version:3, handle, pin})` (16 B) → `EricGetErrormessagesFromXMLAnswer` → `Close` im `finally`. `pdfCallback` kopiert das Protokoll-PDF direkt aus dem RAM in `seal()` → Garage-S3.

---

## 5. Offen, Risiken & bewusst ausgelassen

**Offen:**
- [ ] **Eigene Hersteller-ID beantragen + Zulassungsverfahren:** `99999` funktioniert nur lokal (`VALIDIERE`/`DRUCKE`), der ELSTER-Annahmeserver lehnt damit **jedes** `SENDE` ab (`601015001`, auch mit `Testmerker=700000004`). VZ 2022 (Frist **31.12.2026**) daher manuell über Mein ELSTER abgeben.
- [ ] **Client-Bindungen in `packages/eric`:** `EricRegistriereLogCallback`, `EricCreateTH`, `EricPruefeBuFaNummer`, `EricHoleFinanzamtLandNummern`, `EricHoleFinanzaemter`, `EricGetAuswahlListen`, `EricZertifikatOeffnenAusBytes`, `EricHoleZertifikatEigenschaften`, `EricCloseHandleToCertificate`, `EricGetErrormessagesFromXMLAnswer`, `eric_druck_parameter_t` + `eric_verschluesselungs_parameter_t`.
- [ ] ⚠️ **Erst mit eigener Hersteller-ID am Testserver prüfbar:** Annahme von `Testmerker=700000004` + Testzertifikat, Neuaufnahme ohne `StNr`/`ID` (inkl. `<Ordnungsbegriff>` & `<Telenummer>`), Protokoll-PDF-`bezeichner`, NDH-Routing mit `Ziel=CS` und `alias`-Verhalten beim Senden.
- [ ] § 32a-Tarifformel für Günstigerprüfung-/Mob-Vorschau ergänzen; VZ 2026-Plugin abwarten (inkl. Gewerkschaftsfeld ab 2026 ⚠️).

**Bewusst ausgelassen (ohne Schema-Umbau nachrüstbar):** Person B / Zusammenveranlagung, Anlagen Kind / AgB (Art. 9 Opt-in) / § 35a / V / G / EÜR / KAP-INV, Energiepreispauschale 2022 (`E0191301`/`1401`), Krypto-FIFO-Engine, VaSt-Belegabruf (`herkunft: 'edaten'`), Änderungshistorie / Soft-Delete auf `entries`.
