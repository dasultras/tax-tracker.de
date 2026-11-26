# Datenmodell

Kompakte Datengrundlage für **Tax-Tracker** (Einkommensteuer für Arbeitnehmer mit Depot und Krypto, VZ 2022–2026; Anlagen **ESt 1 A, N, KAP, SO, SA, VOR, Sonstiges, Mob**). Baut auf [Steuererklärung.md](Elster/Steuererklärung.md), [ERiC.md](Elster/ERiC.md) und [KI Interface.md](KI%20Interface.md) auf.

> **Grundprinzipien:**
> 1. **Keine Vordruckzeilen in App oder DB.** Anker sind semantische Schlüssel + Code-Mapping auf ERiC-Feldkennungen je Jahr.
> 2. **Nichts Ableitbares speichern.** Status, Pflicht/Antrag, Frist, Pauschalen, AfA-Folgejahre, `Rel_Wechs`-Monate und Mobilitätsprämie rechnet der Server deterministisch.
> 3. **Datenklassen hart trennen.** Klasse A und B liegen verschlüsselt in eigenen Tabellen bzw. verschlüsselt in S3 — MCP sieht nur Klasse C und `filled`-Flags.
> 4. **Ein Fakten-Register.** Alle Jahres-Fakten laufen atomar durch `entries` mit Zod-`discriminatedUnion` im `payload`.

---

## 1. Datenklassen & Sicherheitsgrenzen

| Klasse | Inhalt | Ablage & Verschlüsselung | Sichtbarkeit MCP / KI |
| --- | --- | --- | --- |
| **A** | ELSTER-Zertifikat (`.pfx`), PIN | `certificates.pfx_enc` (AES-256-GCM mit `CERT_KEY`, idealerweise nur im `apps/eric`-Container); **PIN nie gespeichert** (nur transient im RAM bei Upload & Senden) | **Nie.** Metadaten (`label`, `valid_until`) nur in der Web-App |
| **B** | Identität, Adresse, `stnr13`, `bufa`, Bank, Religion, Adressen der Tätigkeitsstätten, B-Belege (z. B. LStB, Bescheid, Protokoll) | `profiles.data_enc` + B-Objekte in Garage-S3 mit derselben `seal()`/`open()`-Funktion (`node:crypto`, AES-256-GCM, `DATA_KEY`) | Nur Projektion `{ filled: Record<key, boolean>, staetten: [{ id, label }] }`. Kein Klartext |
| **C** | Veranlagungsjahre, Anträge, Fakten (`entries`), Beleg-Metadaten, geschwärzte Prüfmeldungen | SQLite (`tax_years`, `documents`, `entries`, `submissions`) | Vollzugriff im Scope des eingeloggten Users |

**Defense-in-Depth gegen B-Leaks:**
- Jeder ERiC-Meldungstext wird vor Speicherung und Rückgabe über `trace` (B-Ziel oder `null` → Standardtext je `fehlerId`) **und** per `replaceAll` gegen alle String-Werte des Profils bereinigt.
- Pflicht-Test: Fixture-Profil anlegen, jedes MCP-Tool aufrufen und prüfen, dass kein Profil-Wert in der Antwort vorkommt.
- B-Routen und Zertifikats-Upload akzeptieren ausschließlich Web-App-Sessions, keine MCP-OAuth-Tokens.

---

## 2. SQLite-Tabellen (Drizzle in `packages/shared`)

Sechs eigene Tabellen (neben `better-auth`). Konventionen: IDs als `TEXT` (zufällige UUID), Geldbeträge als `INTEGER` in Cent (immer im `payload`, nie doppelt), Datumsangaben als ISO-`TEXT` (`YYYY-MM-DD`; im ERiC-XML `TT.MM.JJJJ`), `JSON` als `TEXT CHECK (json_valid(...))` mit Zod-Validierung an der Grenze.

| Tabelle | Kl. | Kernspalten | Schlüssel / Integrität |
| --- | --- | --- | --- |
| `certificates` | **A** | `id`, `user_id`, `label`, `art` (`persoenlich\|idnr\|org`), `valid_until`, `pfx_enc` (`BLOB`), `created_at` | PK `id`, FK `user_id` CASCADE |
| `profiles` | **B** | `user_id`, `data_enc` (`BLOB`, `ProfileSchema`), `updated_at` | PK `user_id`, FK `user_id` CASCADE |
| `tax_years` | **C** | `id`, `user_id`, `jahr` (`INT`, per Zod gegen `JAHRESWERTE` geprüft), `angaben` (`JSON`, `YearAngabenSchema`), `created_at` | PK `id`, UQ(`user_id`, `jahr`) |
| `documents` | **C** *(Datei ggf. B)* | `id`, `user_id`, `s3_key`, `sha256`, `mime`, `size`, `filename`, `klasse` (`B\|C`), `via`, `created_at` | PK `id`, UQ(`s3_key`), UQ(`user_id`, `sha256`) |
| `entries` | **C** | `id`, `tax_year_id`, `kind`, `titel`, `datum` (`NULL`, § 11), `payload` (`JSON`), `herkunft` (`beleg\|nutzer\|geschaetzt`), `via` (OAuth-`client_id` / `web`), `document_id` (`NULL`), `idempotency_key` (`NULL`), `created_at`, `updated_at` | PK `id`, FK `tax_year_id` CASCADE, FK `document_id` → `documents(id)` (Default `NO ACTION`, Owner-Check `documents.user_id === tax_years.user_id` in Fachlogik), UQ(`tax_year_id`, `idempotency_key`), IX(`tax_year_id`, `kind`) |
| `submissions` | **C** *(geschwärzt)* | `id`, `tax_year_id`, `mode` (`validiere\|sende\|sende_test`), `datenart`, `eingaben_sha256`, `ticket`, `eric_code`, `meldungen` (`JSON`), `transferticket` (`NULL`), `protokoll_document_id` (`NULL`), `created_at` | PK `id`, FK `tax_year_id` **`ON DELETE RESTRICT`** |

**Kernregeln:**
- **Read-only nach echtem Senden:** Sobald für ein Jahr eine gültige `submissions`-Zeile mit `mode = 'sende'` existiert, lehnt die Fachlogik jede Änderung an `tax_years`/`entries` sowie das Löschen des Jahres ab. `ON DELETE RESTRICT` schützt Transferticket und Fristnachweis auf DB-Ebene. Testläufe (`mode = 'sende_test'`) sperren das Jahr nicht.
- **Abgeleiteter Status (nicht gespeichert):**
  - `uebermittelt`: es existiert eine gültige Zeile mit `mode = 'sende'`.
  - `geprueft`: die jüngste gültige `validiere`-Zeile hat denselben `eingaben_sha256` (kanonischer Hash über `berechne().eingaben`) wie der aktuelle Stand.
  - `entwurf`: sonst.
- **Gültigkeit einer Prüfung (nicht gespeichert):** `valid = fehler.length === 0 && eric_code ∈ {ERIC_OK, ERIC_GLOBAL_HINWEISE}` — **nicht** `VorgangResult.ok` (siehe Abschnitt 4).
- **Idempotenz:** Gleicher `idempotency_key` mit gleichem Payload liefert die bestehende Zeile, mit anderem Payload `409 Conflict`. Ein wiederholter Dokument-Upload (`sha256`-Treffer) liefert bereits verknüpfte `entries` mit, damit das Modell im neuen Chat nichts doppelt anlegt.

---

## 3. Vollständige Daten- & Feldlandkarte

**Legende ERiC-Anker:** `✔T` = durch `packages/eric/test` belegt (`ESt_2020`) · `✔D` = in [Steuererklärung.md](Elster/Steuererklärung.md) aus SDK-Schema-Doku 2022–2025 belegt · `⚠️` = nicht gegen natives SDK verifiziert (nur Mock oder offen).

### 3.1 Stammdaten (`profiles.data_enc`, Klasse B, 1× je User)

| Schlüssel | Kard. | ERiC-Anker | Prüfung / Regel |
| --- | --- | --- | --- |
| `person.{idnr,name,vorname,titel?,geburtsdatum}` | 1 | `E0100081`, `E0100201`, `E0100301`, `E0101004` ✔D; `E0100401` ✔T | `pruefeIdNr` (im Testmerker-Modus überspringen, da führende `0` absichtlich ungültig) |
| `adresse.{strasse,hausnr,hausnr_zusatz?,ergaenzung?,plz?,plz_ausland?,ort,staat?}` | 1 | `E0101104`, `E0101206`, `E0101207`, `E0101301`, `E0100601`, `E0101405`, `E0100602`, `E0101403` ✔D | Zod |
| `telefon?` | 0..1 | `E0100008` ✔D | freiwillig |
| `bufa` | 1 | 4-stellige Bundesfinanzamtsnummer | Pflicht (ermöglicht Erstabgabe ohne Steuernummer). Prüfung über `EricPruefeBuFaNummer` (`ffi.ts:61`, noch zu wrappen); Finanzamtsliste über `EricHoleFinanzaemter` |
| `stnr13?` | 0..1 | `Vorsatz/StNr` ✔T | optional für Erstabgeber; Eingabe im Bescheidformat + `bufa` → `makeElsterSteuernummer` → `pruefeSteuernummer`. Vorsatz ohne StNr ⚠️ |
| `fa_bisher_by_year` | 0..n | `E0100006` ✔D | `Record<number, string>`, nur im Umzugsjahr belegt |
| `bank.{iban?,iban_ausland?,bic?,inhaber?,keine}` | 1 | `E0102102` ✔T; `E0102603`, `E0102201`, `E0101601`/`02`, `E0102002` ✔D | `pruefeIBAN`, `pruefeBIC`; In-/Ausland nach Ländercode |
| `religion[]` = `{ ab, code }` | n | `E0100402` **oder** `E0101105` (ab 2024) + `E0100410`–`E0100421` (`Rel_Wechs`) ✔D | Änderungsart (`1` Austritt / `2` Wechsel / `3` Eintritt) wird aus Code-Übergang abgeleitet; Monatsregel NRW aus `bufa` (`5…`), siehe Abschnitt 4 |
| `staetten[]` = `{ id, label, plz, ort, strasse }` | n | N `E0203501` ✔D | MCP sieht nur `{ id, label }`; `n.wege` referenziert `staette_id` |

### 3.2 Veranlagungsjahr (`tax_years.angaben`, Klasse C, 1× je User × Jahr)

| Schlüssel | ERiC-Anker | Regel / Ableitung |
| --- | --- | --- |
| `beruf` | `E0100403` ✔D | aus Vorjahr vorbelegbar |
| `antraege.{spar_zulage?,kist_kap?,verlustfeststellung?}` | `Art_Erkl`: `E0100002`, `E0100009`, `E0100003` ✔D | `E0100001` immer implizit `1`. `E0100302` + Anlage Mob (`E0420401`, `E0420501` ✔D) werden automatisch aus `n.wege` mit `km >= 21` abgeleitet |
| `elstam_freibetrag` (bool) | – (nur Pflichtprüfung) | § 46 Abs. 2 Nr. 4 EStG → Pflichtveranlagung |
| `ergaenzend` (`keine\|nicht_erklaerbar\|abweichend\|vertieft\|mehrere`) + `ergaenzend_text?` | `E0109814` / `E0109815` ✔D (Freitext ⚠️) | ab 2025 Code `1`–`4`, bis 2024 Flag; Jahres-Delta im Mapper |
| `belege_nachgereicht` (bool) | `E0100012` ✔D | |
| `kap.{guenstiger,ueberpruefung}` | KAP Z. 4 / Z. 5 ⚠️ | Default `guenstiger: true` bei niedrigem Grenzsteuersatz |
| `verlust.{vortrag_beruecksichtigen,verzicht_ruecktrag}` | Sonstiges Z. 17 / Z. 18 ⚠️ | Verzicht nur insgesamt (§ 10d Abs. 1 EStG) |

**Abgeleitet pro Jahr (nicht gespeichert):** Pflicht- vs. Antragsveranlagung (§ 46 Abs. 2 EStG — u. a. `lstb.steuerklasse === 6`, `elstam_freibetrag`, `est1a.lohnersatz > 410 €`, `kap.ohne_abzug` nach § 32d Abs. 3 S. 3, `verlust.vortrag_beruecksichtigen` nach § 56 S. 2 EStDV), Abgabe-/Festsetzungsfrist (§ 149 / §§ 169–171 AO) und VaSt-eDaten-Fenster (4 Jahre, ab Ende Februar).

### 3.3 Fakten (`entries`, Klasse C, n× je Jahr)

Die Anlage leitet sich immer aus `kind` ab. Alle Geldfelder enden auf `_cent` (`z.int().nonnegative()`, Ausnahmen explizit gekennzeichnet).

| `kind` | `payload` (Zod `strictObject`) | Anlage → ERiC-Anker | Berechnung / Fachregel |
| --- | --- | --- | --- |
| `lstb` | `{ arbeitgeber_label, steuerklasse: 1..6, brutto_cent, lohnsteuer_cent, soli_cent, kist_cent, rv_an_cent, rv_ag_cent, kv_an_cent, pv_an_cent, av_an_cent, ag_ersatz_fahrten_cent?, kv_zuschuss_cent? }` | N `E0200201` ✔T, Rest ⚠️; VOR ⚠️; SA `E0107601` ✔T | `steuerklasse === 6` löst Pflichtveranlagung aus (und trennt N-Spalten ⚠️). `kist_cent` fließt automatisch in `sa.kist.gezahlt` (verhindert ERiC-Hinweis `101180001`). AG-/AN-Anteile getrennt halten (Midijob) |
| `est1a.lohnersatz` | `{ betrag_cent, art, eu: bool }` | ESt 1 A `E0104801` / `E0103910` ✔D | nur Beträge außerhalb Anlage N; > 410 € → Pflichtveranlagung |
| `n.wege` | `{ staette_id, km, tage, verkehrsmittel: 'pkw'\|'sonstige', oepnv_kosten_cent? }` | N `E0203503`/`E0203504` ⚠️, `E0203501` ✔D; Mob `E0420401`/`E0420501` ✔D | **Rohwerte (`km`, `tage`) ins XML.** Vorschau: Staffel nach `JAHRESWERTE[jahr]`; 4.500-€-Deckel nur bei `sonstige`; ÖPNV-Günstigervergleich; ab 21 km → Mob-Antrag + Vorschau (14 %, ab 10 €) |
| `n.homeoffice` | `{ tage }` | N `E0204507` ⚠️ | **Rohwert (`tage`) ins XML.** Vorschau: 2022 `min(tage, 120) × 5 €`, ab 2023 `min(tage, 210) × 6 €`. Plausibilität `tage_wege + tage_ho ≤ Kalendertage` |
| `n.arbeitsmittel` | `{ betrag_cent, ust_pct: 19\|7\|0, beruflicher_anteil_pct: 100, ist_computer?: bool, nutzungsdauer_jahre?: int }` | N `E0204401` ⚠️ | **`datum` Pflicht.** Netto-GWG-Prüfung (`betrag / (1 + ust_pct/100) ≤ 800 €`) oder `ist_computer` (1 J., BMF 22.02.2022) → Sofortabzug; sonst lineare AfA monatsgenau (§ 7 Abs. 1 S. 4) über **alle** Jahre des Users |
| `n.berufsverband` | `{ betrag_cent, gewerkschaft: bool }` | N `E0204001` ⚠️ (ab 2026 Gewerkschaft ⚠️) | `gewerkschaft: true` wirkt ab VZ 2026 zusätzlich zum AN-Pauschbetrag (§ 9a S. 3 EStG) |
| `n.fortbildung` | `{ betrag_cent, zuschuss_cent: 0 }` | N ⚠️ | Studien-/Fortbildungskosten abzüglich zweckgebundener Zuschüsse |
| `n.reise` | `{ tage, uebernachtung_cent?, erstattung_cent? }` **und genau eins von** `{ km_gefahren, fahrzeug: 'pkw'\|'sonst_motor' }` **oder** `{ fahrtkosten_cent }` | N ⚠️ | 0,30 €/km (Pkw) bzw. 0,20 €/km (sonst. Kfz) oder tatsächliche ÖPNV-/Bahntickets |
| `n.verpflegung` | `{ tage_8h, tage_24h, erstattung_cent? }` | N ⚠️ | 14 € / 28 € je Tag abzüglich AG-Erstattung |
| `n.sonstige` | `{ betrag_cent, art: 'kontofuehrung'\|'bewerbung'\|'umzug'\|'sonstige' }` | N `E0224701` ⚠️ | |
| `kap.bescheinigung` | `{ institut_label, ertraege_cent, aktien_gewinn_cent, verlustbescheinigung_aktien_cent, verlustbescheinigung_sonst_cent, sparer_pb_cent, kapest_cent, soli_cent, kist_cent, ausl_steuer_cent? }` | KAP `E1900701`, `E1901401`, `E1904701` ⚠️ | Verlusttöpfe § 20 Abs. 6 getrennt; nur Verluste mit Verlustbescheinigung (§ 43a Abs. 3 S. 4). Warnung bei `Σ sparer_pb > SPB` (801 € / 1.000 €) |
| `kap.ohne_abzug` | `{ quelle_label, ertraege_cent, ausl_steuer_cent? }` | KAP ⚠️ | Kapitalerträge ohne inländischen Steuerabzug (z. B. Revolut/Binance-Zinsen) → Pflichtveranlagung (§ 32d Abs. 3 S. 3) |
| `so.veraeusserung` | `{ asset, plattform, angeschafft_am, veraeussert_am, erloes_cent, anschaffung_cent, wk_cent }` | SO `E0304403`, `E0304506`, `E0304703` ⚠️ | **`angeschafft_am` Pflicht.** Haltefrist > 1 Jahr → Server lehnt ab („steuerfrei“). Freigrenze § 23 (600 € / 1.000 €) über alle Plattformen zusammen; Gewinne darunter nicht ins XML, Verluste immer |
| `so.leistung` | `{ betrag_cent, art: 'staking'\|'lending'\|'airdrop'\|'sonstige', wk_cent: 0 }` | SO ⚠️ | Freigrenze § 22 Nr. 3 (256 €), getrennt von § 23 |
| `sa.kirchensteuer` | `{ betrag_cent, richtung: 'gezahlt'\|'erstattet' }` | SA `E0107601` ✔T (gezahlt), erstattet ⚠️ | **Nur Beträge außerhalb einer LStB** (Hinweis in `berechne()`, falls betragsgleich zu `lstb.kist`). Erstattungsüberhang § 10 Abs. 4b S. 3 beachten |
| `sa.spende` | `{ betrag_cent, empfaenger_art: 'gemeinnuetzig'\|'partei' }` | SA ⚠️ | |
| `vor.kv_meldung` | `{ kv_basis_cent, pv_cent, wahl_cent? }` | VOR ⚠️ | Kassenmeldung (4-%-Abschlag); nur sofern nicht schon über `lstb` doppelt gezählt (Hinweis in `berechne()`) |
| `vor.versicherung` | `{ betrag_cent, art: 'haftpflicht'\|'unfall'\|'bu'\|'sonstige' }` | VOR ⚠️ | Vorschau gegen 1.900-€-Höchstbetrag (§ 10 Abs. 4 EStG) |
| `offen` | `{ betrag_cent? }` | – (nicht übermittelt) | erscheint als Prüfhinweis „ohne Zuordnung“ |

### 3.4 Code-Tabellen (nicht in SQLite)

Liegen typisiert in `packages/shared/src/steuer/`:
- **`JAHRESWERTE[jahr]`** (aus [jahreswerte.md](../.agents/skills/steuerberater/references/jahreswerte.md)): Grundfreibetrag, AN-Pauschbetrag, Entfernungspauschale-Staffel, Homeoffice-Satz/Deckel, Sparer-Pauschbetrag, Freigrenzen § 23 / § 22 Nr. 3, GWG-Netto-Grenze, Vorsorge-Prozentsätze, Fristen.
- **`FELDER`**: semantischer Schlüssel → `{ klasse, anlage, label, xmlPfad, kennung (mit ab/bis Jahr), format }`. Neues Steuerjahr = Code-Eintrag + Golden-Test, keine DB-Migration.
- **`DATENART[jahr]`**: Auflösung auf `datenartVersion` (z. B. `ESt_2025`, ⚠️ nur `ESt_2020` in der Testsuite, `ESt_2025` manuell geprüft; VZ 2026 im SDK 44.3.6.0 nicht vorhanden → Validieren/Senden für 2026 sperren).

---

## 4. Abgleich gegen den ERiC-Client (`packages/eric`)

1. **Zweistufige Pipeline:**
   - `berechne(jahr, profile, year, entries, allArbeitsmittel)` → `{ eingaben, vorschau, hinweise }`. Rohwerte (km, Tage) gehen in `eingaben`, berechnete Pauschalen und Schätzungen nur in `vorschau`.
   - `buildEst(jahr, eingaben, ticket)` → `{ xml, trace }`. XSD-`sequence`-Reihenfolge wird strikt über die Reihenfolge in `FELDER` eingehalten. `trace` mappt jeden vollen `Feldidentifikator`-Pfad inkl. `[n]`-Index auf `{ entryIds } | { profile: key } | { angabe: key } | null`.
2. **Prozess & `eric.log` (`apps/eric`):** `getEric()` hält das Temp-Log (mit Klartext-Steuernummer) bis zum Prozessende. Stattdessen je Job `using eric = new Eric()` in serialisierter Queue (Init ~2 ms warm, `close()` löscht das Temp-Verzeichnis; `getEric()` und `new Eric()` nie mischen, sonst `ERIC_GLOBAL_MEHRFACHE_INITIALISIERUNG`).
3. **Prüfstatus:** `bearbeiteVorgang(xml, DATENART[jahr], Flag.VALIDIERE | Flag.PRUEFE_HINWEISE)`. `VorgangResult.ok` ist bei reinen Hinweisen `false` (`ERIC_GLOBAL_HINWEISE`). Deshalb immer über `code` auswerten:
   - `ERIC_OK` / `ERIC_GLOBAL_HINWEISE` mit `fehler.length === 0` → gültig.
   - `ERIC_GLOBAL_PRUEF_FEHLER` → Fachfehler am Nutzer/Modell.
   - Alles andere (z. B. `ERIC_IO_READER_SCHEMA_VALIDIERUNGSFEHLER`, `ERIC_IO_TESTHERSTELLERID_GESPERRT` mit leerem Puffer) → Server-/Config-Fehler (500), nie als „fehlerfrei“ melden.
4. **Rückmapping & Schwärzung (`parse.ts`):** Meldungen über den vollen `feldidentifikator` gegen `trace` auflösen (Fallback `feldkennung`, dann `fehlerId` — weil `parse.ts` für `Vorsatz/StNr` keine `feldkennung` extrahiert). Bei B-Zielen oder `ref === null` den ERiC-`text` verwerfen (Standardtext je `fehlerId` + `vordruckZeilennummer`) und zusätzlich gegen alle Profil-Strings bereinigen. Rohes `rueckgabe`-XML nie speichern.
5. **Formale Einzelprüfungen:** `pruefeIdNr`, `pruefeSteuernummer`, `pruefeIBAN`, `pruefeBIC`, `pruefeBuFaNummer` laufen beim Schreiben von `profiles` (nur Web-App). `makeElsterSteuernummer`: bei Fehler **nur** `EricError.code` weitergeben (`message` enthält die Steuernummer).
6. **`Rel_Wechs`:** Ganzjährig gleich → nur `E0100402`. Änderung im Jahr → alle 12 Monate `E0100410`–`E0100421` **ohne** `E0100402`, zusätzlich `E0101105` nur für `jahr >= 2024` (für 2022/2023 ohne `E0101105` ⚠️). NRW-Monatsregel (§ 3 Abs. 2 KiStG NRW: Austritt wirkt ab Folgemonat) über `bufa`-Präfix `5` absichern; andere Länder explizit ablehnen statt raten.
7. **Zertifikats-Handling (Vorbereitung für `SENDE`):** `CERT_KEY` idealerweise exklusiv im `apps/eric`-Container halten (API reicht nur `pfx_enc` + transiente PIN weiter). Falls ERiC eine Datei erwartet, die entschlüsselte PFX nur in eigenem `mkdtemp(0700)` ablegen und im `finally` löschen.

---

## 5. Offen, Risiken & bewusst ausgelassen

**Offen / SDK-Abhängigkeiten:**
- [ ] **Harte Frist VZ 2022 (31.12.2026):** Senden, Zertifikats-FFI, Hersteller-ID und Zulassung fehlen noch — VZ 2022 manuell über Mein ELSTER abgeben (auch das 4-Jahres-Belegabruf-Fenster schließt sich).
- [ ] ⚠️ **Schema-Extraktion:** Alle mit `⚠️` markierten Feldkennungen, XML-Pfade, Formate (ganze Euro vs. Cent) und Mehrfachzeilen-Regeln (u. a. N Steuerklasse 1–5 vs. 6, AG-Fahrtkostenzuschuss steuerfrei vs. pauschal, Verpflegung An-/Abreise & Mahlzeitenkürzung, gemischte Verkehrsmittel, `ergaenzend`-Freitext, Gewerkschaft ab 2026, SO-Summenzeilen) per Skript aus `E10-2022…2025` ziehen, sobald das SDK vorliegt.
- [ ] ⚠️ **`DATENART` & `NutzdatenTicket`:** `Datenartversionmatrix.xml` und Ticket-Zeichensatz/-Länge prüfen (deshalb eigene `submissions.id` getrennt von `ticket`).
- [ ] ⚠️ **Client-Bindungen in `packages/eric`:** `EricPruefeBuFaNummer` & `EricHoleFinanzaemter` wrappen; `SENDE`, `DRUCKE` (Protokoll-PDF — Pflicht vor erstem echtem Senden), Zertifikats-Handle (`pfx`-Pfad vs. Puffer, PIN beim Upload) und `EricGetAuswahlListen` anbinden.
- [ ] ⚠️ **Laufzeit-Test:** Speicherverhalten von `new Eric()` über viele Init/Close-Zyklen prüfen (bisher nur 3 Zyklen gemessen) und `Rel_Wechs` für 2022/2023 testen.
- [ ] Eigene Hersteller-ID beantragen (`99999` nur Testbetrieb) + Zulassungsverfahren; § 32a-Tarifformel für Günstigerprüfung-/Mob-Vorschau ergänzen.

**Bewusst ausgelassen (ohne Schema-Umbau nachrüstbar):** Person B / Zusammenveranlagung, Anlagen Kind / AgB (Art. 9 Opt-in) / § 35a / V / G / EÜR / KAP-INV, Krypto-FIFO-Engine (Rohtransaktionen), VaSt-Belegabruf (`herkunft: 'edaten'`), Änderungshistorie / Soft-Delete auf `entries`.
