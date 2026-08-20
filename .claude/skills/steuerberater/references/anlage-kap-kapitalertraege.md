# Anlage KAP — Einkünfte aus Kapitalvermögen

> Stand der Recherche: 22.07.2026. Steuerrecht ändert sich jährlich - vor Verwendung Aktualität an der verlinkten Originalquelle prüfen.

Fachreferenz für die Bearbeitung der Einkünfte aus Kapitalvermögen (§ 20 EStG) eines ledigen Arbeitnehmers in NRW mit Trade-Republic-Depot, niedrigem Grenzsteuersatz und Krypto-Beständen. Betrifft die Veranlagungszeiträume (VZ) 2021 (erledigt) bis 2026 (Ausblick).

## 1. Systematik der Abgeltungsteuer

Kapitalerträge unterliegen grundsätzlich einem gesonderten Steuertarif von 25 % (Abgeltungsteuer), erhoben durch Steuerabzug an der Quelle. Damit ist die Einkommensteuer auf diese Erträge grundsätzlich abgegolten und sie fließen nicht in den progressiven Tarif ein.

| Element                      | Regel                                                                                         | Norm                             | Quelle                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------- |
| Steuersatz                   | 25 % (gesonderter Tarif)                                                                      | § 32d Abs. 1 S. 1 EStG           | [gesetze-im-internet.de](https://www.gesetze-im-internet.de/estg/__32d.html)     |
| Ermäßigung bei Kirchensteuer | Formel (e − 4q) / (4 + k); e = Kapitaleinkünfte, q = anrechenbare ausl. Steuer, k = KiSt-Satz | § 32d Abs. 1 S. 4 EStG           | [dejure.org](https://dejure.org/gesetze/EStG/32d.html)                           |
| Solidaritätszuschlag         | 5,5 % der KapESt, stets ungeachtet der Milderungszone (Kappung Satz 2 = 11,9 %)               | § 4 S. 1 und **S. 4** SolzG 1995 | [gesetze-im-internet.de](https://www.gesetze-im-internet.de/solzg_1995/__4.html) |
| Kirchensteuer                | Zuschlag zur KapESt, NRW 9 %                                                                  | § 51a Abs. 2b EStG               | [gesetze-im-internet.de](https://www.gesetze-im-internet.de/estg/__51a.html)     |

**Belastungssätze** (Bemessungsgrundlage = Kapitalertrag über dem Sparer-Pauschbetrag):

| Konstellation          | KapESt    | + Soli   | + KiSt   | Gesamt           |
| ---------------------- | --------- | -------- | -------- | ---------------- |
| ohne Kirchensteuer     | 25,00 %   | 1,375 %  | —        | **26,375 %**     |
| mit KiSt NRW (k = 9 %) | 24,4499 % | 1,3447 % | 2,2005 % | **rund 27,99 %** |

Hinweis: Der oft zitierte Wert 27,82 % gilt für k = 8 % (Bayern/BW), **nicht** für NRW. Für NRW mit 9 % beträgt die Gesamtbelastung rund 27,99 % (Kontrollrechnung: auf 1.000,00 EUR Ertrag KapESt 244,50 EUR + Soli 13,45 EUR + KiSt 22,01 EUR = 279,96 EUR). Die Kirchensteuer-Ermäßigung nach § 32d Abs. 1 S. 4 EStG rechnet den Sonderausgabeneffekt bereits pauschal ein — solange in der Abgeltungsteuer verblieben wird (siehe Abschnitt 3, Kirchensteuer-Sonderfall).

**Soli-Falle für dieses Profil:** Obwohl der Nutzer auf seinen Lohn (~20.000,00 EUR brutto) wegen der Soli-Freigrenze **keinen** Solidaritätszuschlag zahlt, wird auf die Abgeltungsteuer trotzdem Soli einbehalten — die Freigrenze nach § 3 Abs. 3 SolzG wird um die Steuern nach § 32d Abs. 3/4 EStG vermindert, der Soli auf die KapESt also unabhängig erhoben ([§ 3 SolzG](https://www.gesetze-im-internet.de/solzg_1995/__3.html)). Das ist ein eigenständiges Argument für die Günstigerprüfung: bei Tarifbesteuerung entfällt dieser Soli vollständig.

### Welche Erträge gehören zu § 20 EStG

| Ertragsart                                | Norm                   | Trade-Republic-Bezug                                          |
| ----------------------------------------- | ---------------------- | ------------------------------------------------------------- |
| Dividenden / Bezüge aus Aktien            | § 20 Abs. 1 Nr. 1 EStG | Aktien-/ETF-Ausschüttungen im Depot                           |
| Zinsen aus Kapitalforderungen             | § 20 Abs. 1 Nr. 7 EStG | Guthabenzinsen auf Verrechnungskonto (praxisrelevant ab 2023) |
| Veräußerungsgewinne Aktien/Fonds/Derivate | § 20 Abs. 2 EStG       | Verkäufe im Depot, **keine Haltefrist, keine Freigrenze**     |

Quelle durchgehend: [§ 20 EStG](https://www.gesetze-im-internet.de/estg/__20.html).

**Abgrenzung zu § 23 EStG (wichtig bei diesem Nutzer):** Aktien, Fonds/ETFs, Anleihen und Zertifikate laufen ohne Haltefrist über § 20 Abs. 2 EStG. Kryptowerte laufen über § 23 EStG (Anlage SO, Jahresfrist, Freigrenze). Bei Edelmetall-ETC mit Lieferanspruch (physisch besichertes Gold/Silber) und bei Fremdwährungsgeschäften ist die Zuordnung gesondert zu prüfen — hier greift ggf. ebenfalls § 23 EStG ([§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html)). Trade Republic bietet solche Produkte im selben Depot an, daher nicht pauschal "alles außer Krypto ist § 20".

**Kapitalmaßnahmen (§ 20 Abs. 4a EStG):** Aktientausch, Verschmelzung, Abspaltung/Spin-off und Bezugsrechte werden grundsätzlich steuerneutral behandelt (Fortführung der Anschaffungskosten). Banken buchen dabei häufig mit Ersatzwerten oder auf die Ersatzbemessungsgrundlage (führt zu Eintrag in der Zeile für Ersatzbemessungsgrundlage und löst einen Antrag nach § 32d Abs. 4 EStG aus). Eigener Prüfpunkt, falls im Depot solche Ereignisse auftraten ([§ 20 EStG](https://www.gesetze-im-internet.de/estg/__20.html)).

## 2. Wann die Anlage KAP abgegeben werden MUSS und wann sie freiwillig sinnvoll ist

**Grundweiche:** Inländische auszahlende Stelle → Steuerabzug erfolgt → Anlage KAP grundsätzlich **freiwillig**. Ausländische Stelle → kein Steuerabzug → Anlage KAP **zwingend** (§ 44 Abs. 1 S. 4 Nr. 1 Buchst. a EStG, [§ 44 EStG](https://www.gesetze-im-internet.de/estg/__44.html)).

### Pflicht zur Abgabe (Pflichtveranlagung)

| Fall                                                                                        | Norm               | Quelle                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------- |
| Kapitalerträge ohne Steuerabzug (ausl. Broker, ausl. verwahrte Fonds, FA-Erstattungszinsen) | § 32d Abs. 3 EStG  | [gesetze-im-internet.de](https://www.gesetze-im-internet.de/estg/__32d.html) |
| Kirchensteuerpflicht, aber keine KiSt einbehalten (Sperrvermerk / ausl. Stelle)             | § 51a Abs. 2d EStG | [gesetze-im-internet.de](https://www.gesetze-im-internet.de/estg/__51a.html) |

Für diesen Nutzer relevant: Zinsen/Earn-Erträge bei **Binance/Revolut** ohne deutschen Steuerabzug, **soweit** sie als § 20-Erträge einzuordnen sind. Ob Staking-/Earn-Rewards § 20, § 22 Nr. 3 oder § 23 EStG sind, wird in der Krypto-Spur entschieden — erst danach steht fest, welche Beträge überhaupt in die Anlage KAP gehören. Erfassung dann in der Zeile "ausländische Kapitalerträge ohne Steuerabzug" bzw. "inländische Erträge ohne Steuerabzug".

### Freiwillige Abgabe (Antragsveranlagung) — für diesen Nutzer der Regelfall

| Antragsgrund                                                                                                                  | Norm              | Nutzen                                  |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------------- | --------------------------------------- |
| Günstigerprüfung (Tarifbesteuerung, wenn günstiger)                                                                           | § 32d Abs. 6 EStG | senkt Steuer bei Grenzsteuersatz < 25 % |
| Überprüfung des Steuereinbehalts (Sparer-Pauschbetrag nicht ausgeschöpft, Ersatzbemessungsgrundlage, Verluste, ausl. Steuern) | § 32d Abs. 4 EStG | Erstattung zu viel einbehaltener KapESt |

Beide Anträge sind unabhängig und kombinierbar; bei diesem Nutzer sollten in der Regel **beide** angekreuzt werden.

**Nichtveranlagungsbescheinigung (§ 44a Abs. 2 S. 1 Nr. 2 EStG):** Voraussetzung ist, dass eine Veranlagung zur Einkommensteuer voraussichtlich nicht in Betracht kommt bzw. voraussichtlich keine Einkommensteuer festzusetzen ist ([§ 44a EStG](https://www.gesetze-im-internet.de/estg/__44a.html)). Bei durchgehendem Gehalt von ~20.000,00 EUR ist das **nicht** einschlägig — hier ist die Günstigerprüfung das richtige Instrument, nicht die NV-Bescheinigung.

## 3. Günstigerprüfung nach § 32d Abs. 6 EStG

**Regel:** Auf Antrag werden die Kapitaleinkünfte der tariflichen Einkommensteuer unterworfen, **wenn** dies zu einer niedrigeren Einkommensteuer einschließlich Zuschlagsteuern führt. Der Antrag gilt einheitlich für sämtliche Kapitalerträge (§ 32d Abs. 6 S. 1 EStG, [dejure.org](https://dejure.org/gesetze/EStG/32d.html)).

**Entscheidungsregel:** Der Antrag lohnt sich, wenn der persönliche **Grenz**steuersatz unter 25 % liegt (nicht der Durchschnittssteuersatz). Finanzverwaltung wörtlich: bei Grenzsteuersatz unter 25 % kann sich der Antrag lohnen ([Finanzverwaltung BW](https://finanzamt-bw.fv-bwl.de/,Lde/Startseite/Service/Mir+wurde+Kapitalertragsteuer+_Abgeltungsteuer_+von+den+Kapitalertraegen+einbehalten_+Kann+ich+eine+Reduzierung+der+Abgeltungsteuer+erreichen_+wenn+ich+nur+geringe+andere+Einkuenfte+habe_)). Der exakte Schwellenwert des zu versteuernden Einkommens ist je VZ mit dem BMF-Abgabenrechner nachzurechnen, da Grundfreibetrag und Tarif jährlich angepasst wurden.

**Antrag:** Ankreuzfeld in **Zeile 4** der Anlage KAP ("Günstigerprüfung für sämtliche Kapitalerträge"). In ELSTER ein Ja/Nein-Feld. Die Zeile 4 als Ort des Antrags ist durch unabhängige Quellen bestätigt; die konkrete Kennzahl ist je VZ am amtlichen Vordruck zu prüfen.

### Kein Werbungskostenabzug — es bleibt beim Pauschbetrag

Auch bei der Günstigerprüfung findet § 20 Abs. 9 EStG Anwendung; ein Abzug tatsächlicher Werbungskosten (Depotgebühren, Transaktionskosten, Fachliteratur) ist ausgeschlossen — es bleibt beim Sparer-Pauschbetrag (BFH v. 28.01.2015 - VIII R 13/13, [bundesfinanzhof.de](https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/STRE201510074/); Parallelentscheidung VIII R 34/13).

### Antragsfrist — praktisch der wichtigste Punkt

Der Antrag ist innerhalb der ESt-Berechnung ergebnisneutral (das FA wendet die Tarifbesteuerung nur an, wenn sie günstiger ist), **aber verfahrensrechtlich nicht unbegrenzt nachholbar.** Nach Bestandskraft des Bescheids greift der Antrag nur noch, wenn eine Änderungsvorschrift greift; § 173 Abs. 1 Nr. 2 AO scheitert regelmäßig am groben Verschulden, wenn abgeltend besteuerte Kapitalerträge in der Erklärung bewusst weggelassen wurden (BFH v. 12.05.2015 - VIII R 14/13, BStBl II 2015, 806, [bundesfinanzhof.de](https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/STRE201510209/)).

**Konsequenz:** Die Anlage KAP mit Kreuz in Zeile 4 gehört bei **jedem** offenen VZ in die **erste** Erklärung bzw. muss vor Bestandskraft gestellt werden. Für VZ 2022 also spätestens bis zum Ablauf der Festsetzungsfrist am **31.12.2026**.

### Nebenwirkung der Günstigerprüfung — für dieses Profil gefährlich

Die Günstigerprüfung erhöht den **Gesamtbetrag der Einkünfte** und das **zu versteuernde Einkommen**. § 32d Abs. 6 S. 1 EStG vergleicht ausdrücklich nur die Einkommensteuer einschließlich Zuschlagsteuern — nicht Nebeneffekte außerhalb der ESt. Kritisch bei einem dualen Studenten im öffentlichen Dienst mit vermögenswirksamen Leistungen:

| Vergünstigung                                            | zvE-Grenze bis VZ 2023 | ab VZ 2024    |
| -------------------------------------------------------- | ---------------------- | ------------- |
| Arbeitnehmer-Sparzulage (wohnungswirtschaftl./Bausparen) | 17.900,00 EUR          | 40.000,00 EUR |
| Arbeitnehmer-Sparzulage (Vermögensbeteiligungen)         | 20.000,00 EUR          | 40.000,00 EUR |
| Wohnungsbauprämie                                        | 35.000,00 EUR          | 35.000,00 EUR |

Quelle: [bausparkassen.de](https://www.bausparkassen.de/2023/11/17/arbeitnehmer-sparzulage-einkommensgrenzen-werden-ab-2024-mehr-als-verdoppelt/). In den **VZ 2022 und 2023** kann der Günstigerprüfungsantrag die Sparzulage kosten, obwohl die Einkommensteuer sinkt. Vor Antragstellung für 2022/2023 prüfen, ob die zvE-Erhöhung eine dieser Grenzen kippt, und gegenrechnen.

### Rechenbeispiel (Orientierung, ~20.000,00 EUR Bruttolohn)

Ausgangslage VZ 2024: Bruttolohn 20.000,00 EUR, hohe Werbungskosten aus dem dualen Studium/Zweitstudium (Fahrten, Semesterbeitrag, Arbeitsmittel), ledig, StKl 1. Angenommen 1.200,00 EUR Kapitalerträge, davon nach Sparer-Pauschbetrag (1.000,00 EUR) noch 200,00 EUR steuerpflichtig.

- **Abgeltungsteuer:** 200,00 EUR × 26,375 % (ohne KiSt) = 52,75 EUR KapESt+Soli, plus KiSt falls noch kirchensteuerpflichtig.
- **Tarifbesteuerung (Günstigerprüfung):** Nach Abzug von Werbungskosten und Grundfreibetrag liegt das zvE so niedrig, dass der Grenzsteuersatz deutlich unter 25 % liegt oder die 200,00 EUR ganz im Grundfreibetrag/unter der Progression aufgehen → Steuer auf die Kapitalerträge nahe 0. Zusätzlich entfällt der Soli auf die Kapitalerträge vollständig.
- **Ergebnis:** In aller Regel Erstattung der einbehaltenen KapESt+Soli. Das FA rechnet automatisch die günstigere Variante.

Der konkrete Betrag hängt vom zvE ab und ist mit dem amtlichen BMF-Abgabenrechner je VZ nachzurechnen. Die Richtung ist bei diesem Einkommensniveau eindeutig zugunsten der Günstigerprüfung — vorbehaltlich der oben genannten VL-Nebenwirkung für 2022/2023.

### Kirchensteuer-Sonderfall bei Günstigerprüfung

Wichtig und leicht zu übersehen: Führt die Günstigerprüfung zur Tarifbesteuerung, werden die Kapitalerträge Teil des zvE; die darauf entfallende Kirchensteuer ist dann als Sonderausgabe nach § 10 Abs. 1 Nr. 4 EStG **abziehbar** ([§ 10 EStG](https://www.gesetze-im-internet.de/estg/__10.html)). Das Abzugsverbot des § 10 Abs. 1 Nr. 4 EStG nennt nur die KiSt "als Zuschlag zur Kapitalertragsteuer oder als Zuschlag auf die nach § 32d Abs. 1 ermittelte Einkommensteuer" — § 32d Abs. 6 wird gerade **nicht** genannt. Also: nur bei Verbleib in der Abgeltungsteuer (§ 32d Abs. 1) ist die KiSt auf Kapitalerträge nicht zusätzlich als Sonderausgabe ansetzbar (sonst Doppelerfassung); bei erfolgreicher Günstigerprüfung dagegen schon. Da beim Nutzer die Günstigerprüfung der Regelfall sein soll, ist diese Konstellation aktiv mitzuregeln — für die kirchensteuerpflichtige Zeit 2021 bis zum Austritt 2025.

## 4. Sparer-Pauschbetrag und Freistellungsauftrag

Als Werbungskosten wird pauschal ein Sparer-Pauschbetrag abgezogen; der Abzug tatsächlicher Werbungskosten ist ausgeschlossen (§ 20 Abs. 9 EStG). Der Pauschbetrag darf nicht höher sein als die verrechneten Kapitalerträge, kann also nie zu negativen Kapitaleinkünften führen (§ 20 Abs. 9 S. 4 EStG, [dejure.org](https://dejure.org/gesetze/EStG/20.html)).

| VZ   | Sparer-Pauschbetrag (ledig) | Rechtsgrundlage                                         |
| ---- | --------------------------- | ------------------------------------------------------- |
| 2021 | 801,00 EUR                  | § 20 Abs. 9 EStG a.F.                                   |
| 2022 | 801,00 EUR                  | § 20 Abs. 9 EStG a.F.                                   |
| 2023 | 1.000,00 EUR                | JStG 2022 v. 16.12.2022, BGBl. I S. 2294, ab 01.01.2023 |
| 2024 | 1.000,00 EUR                | § 20 Abs. 9 EStG                                        |
| 2025 | 1.000,00 EUR                | § 20 Abs. 9 EStG                                        |
| 2026 | 1.000,00 EUR                | § 20 Abs. 9 EStG                                        |

Quelle: [§ 20 EStG](https://www.gesetze-im-internet.de/estg/__20.html), [Finanzamt NRW](https://www.finanzamt.nrw.de/steuerinfos/privatpersonen/einkuenfte-aus-kapitalvermoegen/sparerpauschbetrag-freistellungsauftrag). Zusammenveranlagte: doppelter Betrag (hier nicht einschlägig).

**Freistellungsauftrag (§ 44a EStG):** Der Pauschbetrag wird über einen Freistellungsauftrag an der Quelle berücksichtigt; er kann auf mehrere Institute aufgeteilt werden, darf in Summe aber 1.000,00 EUR nicht überschreiten. Vor 2023 erteilte Aufträge wurden von den Instituten automatisch um 24,844 % erhöht (801,00 → 1.000,00 EUR) zum 01.01.2023.

**Praxis bei diesem Nutzer:** Bei Trade Republic + Binance + Revolut prüfen, ob die Summe der Freistellungsaufträge 1.000,00 EUR übersteigt — das ist unzulässig und wird über die Meldungen an das BZSt erkannt. Optimal ist, den Auftrag dem Institut mit den höchsten laufenden Erträgen (Zinsen/Dividenden) zuzuweisen.

## 5. Verlustverrechnung und § 20 Abs. 6 EStG

**Grundregeln (unverändert, VZ 2021-2026, [dejure.org](https://dejure.org/gesetze/EStG/20.html)):**

- Verluste aus Kapitalvermögen sind **nicht** mit anderen Einkunftsarten ausgleichbar und **nicht** nach § 10d abziehbar (§ 20 Abs. 6 S. 1-3 EStG). Kein Rücktrag, nur zeitlich unbegrenzter **Vortrag** innerhalb § 20 EStG (gesonderte Verlustfeststellung, § 10d Abs. 4 sinngemäß).
- **Aktien-Verlustverrechnungskreis (besteht fort):** Verluste aus der Veräußerung von **Einzelaktien** dürfen nur mit Gewinnen aus Aktienveräußerungen verrechnet werden (§ 20 Abs. 6 S. 4 EStG). Betrifft **nur Einzelaktien**, nicht Aktien-ETFs/Fonds — Fondsverluste sind allgemeine Verluste.

### Aufgehobene Beschränkungen — häufige Fehlerquelle

Die zusätzlichen Sonder-Verrechnungskreise für Termingeschäfte und für wertlose Wirtschaftsgüter (jeweils mit 20.000-EUR-Jahresgrenze) wurden durch das **JStG 2024** ersatzlos gestrichen und sind **auf alle offenen Fälle nicht mehr anzuwenden** (§ 52 Abs. 28 S. 25 und S. 26 EStG, [gesetze-im-internet.de](https://www.gesetze-im-internet.de/estg/__52.html)).

| Beschränkung                                                          | eingeführt (JStG 2020)                         | gilt erstmals | aufgehoben                    |
| --------------------------------------------------------------------- | ---------------------------------------------- | ------------- | ----------------------------- |
| Termingeschäfte, 20.000 EUR (§ 20 Abs. 6 S. 5 a.F.)                   | 21.12.2020, BGBl. I S. 3096                    | VZ 2021       | JStG 2024, alle offenen Fälle |
| Forderungsausfall / wertlose Wirtschaftsgüter (§ 20 Abs. 6 S. 6 a.F.) | zunächst VZ 2020 (10.000 EUR), dann 20.000 EUR | VZ 2020       | JStG 2024, alle offenen Fälle |

JStG 2024: ausgefertigt 02.12.2024, verkündet 05.12.2024 (BGBl. I 2024 Nr. 387), in Kraft 06.12.2024 ([dejure.org](https://dejure.org/BGBl/2024/BGBl._I_Nr._387)). Auslöser war BFH v. 07.06.2024 - VIII B 113/23 (AdV): die Termingeschäfts-Beschränkung ist bei summarischer Prüfung nicht mit Art. 3 Abs. 1 GG vereinbar ([bundesfinanzhof.de](https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/STRE202410113/)).

**Praxisfolge:** Für VZ 2021-2023 gilt die Beschränkung nicht mehr, **sofern der Bescheid noch offen ist** (Einspruch, Vorbehalt der Nachprüfung, Vorläufigkeitsvermerk oder Änderungsmöglichkeit nach AO). Bestandskräftige Bescheide sind nicht mehr änderbar.

**Bankenumsetzung erst ab 01.01.2026:** Bis einschließlich 2025 führen die Banken die alten Töpfe im KapESt-Abzug fort ([lohnsteuer-kompakt.de](https://www.lohnsteuer-kompakt.de/steuerwissen/verluste-aus-termingeschaeften-steuererleichterung-fuer-anleger/)). Deshalb weist die Steuerbescheinigung bis VZ 2025 weiterhin getrennte Zeilen für Termingeschäftsverluste und wertlose Wirtschaftsgüter aus. **Diese Werte laut Bescheinigung eintragen — die volle Verrechnung nimmt das Finanzamt vor. Nicht selbst umbuchen oder "korrigieren".**

### Verlustbescheinigung (institutsübergreifende Verrechnung)

Sollen Verluste bei einem Institut mit Gewinnen bei einem **anderen** Institut verrechnet werden, ist eine Verlustbescheinigung nach § 43a Abs. 3 S. 4 EStG erforderlich (§ 20 Abs. 6 S. 5 n.F. i.V.m. § 43a Abs. 3 S. 4 EStG).

- **Ausschlussfrist:** unwiderruflicher Antrag bis **15. Dezember** des laufenden Jahres bei der auszahlenden Stelle (§ 43a Abs. 3 S. 5 EStG, [gesetze-im-internet.de](https://www.gesetze-im-internet.de/estg/__43a.html)). Nicht verlängerbar.
- **Nebenwirkung:** Mit der Bescheinigung **entfällt** der bankinterne Verlustvortrag ins Folgejahr. Nur beantragen, wenn die Verluste tatsächlich in der Veranlagung gebraucht werden.
- **Zeitkritisch heute:** Für das laufende Jahr 2026 läuft die Frist am **15.12.2026** ab. Nur nutzen, wenn TR-Verluste gegen Gewinne bei einem anderen Institut verrechnet werden sollen.

## 6. Investmentfonds: Vorabpauschale, Teilfreistellung, Basiszins

### Vorabpauschale (§ 18 InvStG)

Jährliche Mindestbesteuerung thesaurierender/schwach ausschüttender Fonds. Formel ([§ 18 InvStG](https://www.gesetze-im-internet.de/invstg_2018/__18.html)):

> Basisertrag = Rücknahmepreis am 01.01. × Basiszins × 0,7

Steuerpflichtig ist der **niedrigere** Wert aus Basisertrag und tatsächlicher Wertsteigerung im Jahr (§ 18 Abs. 1). Bei Kursverlust im Jahr fällt **keine** Vorabpauschale an. Im Erwerbsjahr Zwölftelung (§ 18 Abs. 2).

**Zufluss und Zuordnung (§ 18 Abs. 3 InvStG):** Die Vorabpauschale gilt am **ersten Werktag des Folgejahres** als zugeflossen. Zentraler Zuordnungsfehler vermeiden:

| Vorabpauschale für Jahr | Basiszins-Stichtag  | Zufluss     | gehört in VZ |
| ----------------------- | ------------------- | ----------- | ------------ |
| 2024                    | 02.01.2024 (2,29 %) | 02.01.2025  | **VZ 2025**  |
| 2025                    | 02.01.2025 (2,53 %) | Anfang 2026 | **VZ 2026**  |
| 2026                    | 02.01.2026 (3,20 %) | 04.01.2027  | VZ 2027      |

**Basiszins-Zeitreihe** (Bundesbank, veröffentlicht durch BMF, § 18 Abs. 4 InvStG):

| Stichtag | Basiszins | Vorabpauschale? | Beleg                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | --------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2021     | −0,45 %   | nein (negativ)  | ⚠️ nur sekundär (Wikipedia), vor Verwendung gegen Steuerbescheinigung prüfen                                                                                                                                                                                                                                                                                                                                |
| 2022     | −0,05 %   | nein (negativ)  | ⚠️ nur sekundär, vor Verwendung prüfen                                                                                                                                                                                                                                                                                                                                                                      |
| 2023     | 2,55 %    | ja              | ⚠️ nur sekundär, vor Verwendung prüfen                                                                                                                                                                                                                                                                                                                                                                      |
| 2024     | 2,29 %    | ja              | ⚠️ nur sekundär, vor Verwendung prüfen                                                                                                                                                                                                                                                                                                                                                                      |
| 2025     | 2,53 %    | ja              | mittelbar über Bezug im BMF-Schreiben v. 13.01.2026 (BMF v. 10.01.2025, BStBl I S. 273)                                                                                                                                                                                                                                                                                                                    |
| 2026     | 3,20 %    | ja              | primär: [BMF v. 13.01.2026, IV C 1 - S 1980/00230/012/001 (PDF)](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Investmentsteuer/2026-01-13-basiszins-berechnung-vorabpauschale.pdf?__blob=publicationFile&v=1); bestätigt durch [Haufe](https://www.haufe.de/steuern/finanzverwaltung/18-abs-4-invstg-basiszins-zur-berechnung-der-vorabpauschale_164_481896.html) |

Zeitreihe: [Wikipedia](https://de.wikipedia.org/wiki/Vorabpauschale). **Praktische Folge:** Wegen negativer Basiszinsen fiel für 2021 und 2022 keine Vorabpauschale an — in den Erklärungen **VZ 2022 und VZ 2023** kann daher keine Vorabpauschale enthalten sein. Die Werte 2021-2024 sind nur sekundär belegt und vor Ansatz gegen die TR-Steuerbescheinigung abzugleichen.

**Praxisfalle Steuereinzug:** Da kein Geldzufluss stattfindet, darf die auszahlende Stelle die Steuer auf die Vorabpauschale vom Verrechnungskonto einziehen (§ 44 Abs. 1 S. 4 Nr. 5 EStG). Anfang Januar muss auf dem TR-Verrechnungskonto genug Guthaben liegen. Reicht es nicht und widerspricht der Anleger, meldet die Bank dies dem FA — dann muss der Betrag zwingend über die Anlage KAP veranlagt werden.

### Teilfreistellung (§ 20 InvStG)

Für Privatanleger steuerfreier Anteil der Investmenterträge (gilt für Ausschüttungen, Veräußerungsgewinne **und** Vorabpauschale):

| Fondstyp                            | Voraussetzung               | Teilfreistellung (Privat) |
| ----------------------------------- | --------------------------- | ------------------------- |
| Aktienfonds                         | > 50 % Kapitalbeteiligungen | 30 %                      |
| Mischfonds                          | ≥ 25 % Kapitalbeteiligungen | 15 %                      |
| Immobilienfonds                     | > 50 % Immobilien           | 60 %                      |
| Auslands-Immobilienfonds            | > 50 % ausl. Immobilien     | 80 %                      |
| sonstige (z.B. reiner Anleihen-ETF) | —                           | 0 %                       |

Quelle: [§ 20 InvStG](https://www.gesetze-im-internet.de/invstg_2018/__20.html), [Finanzamt NRW](https://www.finanzamt.nrw.de/steuerinfos/privatpersonen/einkuenfte-aus-kapitalvermoegen/ertraege-aus-investmentfonds). Die Immobilien-Teilfreistellung schließt die Aktien-Teilfreistellung aus. Die inländische Bank berücksichtigt die Teilfreistellung bereits beim Steuerabzug — in der Anlage KAP sind die Werte **laut Steuerbescheinigung** (also bereits nach Teilfreistellung) zu übernehmen.

**Anlage KAP-INV:** Nur nötig bei Investmenterträgen ohne inländischen Steuerabzug (im Ausland verwahrte Fondsanteile). Bei rein inländisch geführtem TR-Depot **nicht** erforderlich, da Trade Republic den Steuerabzug vornimmt und eine Steuerbescheinigung ausstellt.

## 7. Kirchensteuer bei in- und ausländischen Depotstellen

| Aspekt                            | Regel                                                                                                 | Norm               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------ |
| KiSt als Zuschlag zur KapESt      | Bemessungsgrundlage = KapESt (nicht der Ertrag); NRW 9 %                                              | § 51a Abs. 2b EStG |
| Automatischer Abzug (inl. Stelle) | KiStAM-Abruf beim BZSt: Regelabfrage 01.09.–31.10., Stichtag 31.08.; Anlassabfrage bei Kontoeröffnung | § 51a Abs. 2c EStG |
| Kein Abzug erfolgt                | Veranlagung zur KiSt nach Jahresablauf, Erklärungspflicht                                             | § 51a Abs. 2d EStG |
| Sperrvermerk                      | widerspricht KiStAM-Übermittlung, löst Erklärungspflicht aus; Antrag bis 30.06.                       | § 51a Abs. 2e EStG |

Quellen: [§ 51a EStG](https://www.gesetze-im-internet.de/estg/__51a.html), [BZSt KiStAM](https://www.bzst.de/DE/Privatpersonen/Kapitalertraege/KirchensteuerAbgeltungssteuer/kirchensteuerabgeltungssteuer.html).

**Inländische Stelle (Trade Republic):** Behält bei hinterlegtem KiStAM Kirchensteuer automatisch ein → für die reine KiSt keine Erklärungspflicht. **Ausländische Stelle (z.B. Krypto-/Ertragsplattformen ohne deutschen Abzug):** keine automatische KiSt → Pflicht zur Veranlagung nach § 51a Abs. 2d EStG.

**Kirchenaustritt 2025 — konkrete Folge:** Maßgeblich ist der Stichtag 31.08. Austritt und Meldung an das BZSt bis 31.08.2025 → Änderung wirkt über die Regelabfrage Herbst 2025 ab dem Kalenderjahr **2026**. Bei späterem Austritt berücksichtigt die Bank ihn regulär erst ab 2027, sofern keine Anlassabfrage veranlasst wird. **Prüfen:** Hat Trade Republic in 2025/2026 nach dem Austritt noch KiSt auf Kapitalerträge einbehalten? Korrektur dann über Anlassabfrage/Storno bei der Bank, über die Anlage KAP oder Erstattungsantrag bei der Religionsgemeinschaft (Austrittsbescheinigung als Nachweis — Mechanik siehe offene Punkte). Nach dem Austritt ist ein Sperrvermerk gegenstandslos und sollte nicht gesetzt werden.

### Trade Republic als inländische auszahlende Stelle

Trade Republic Bank GmbH, Brunnenstr. 19-21, 10119 Berlin, BaFin-ID 10150368, CRR-Kreditinstitut; Vollbanklizenz 05./06.12.2023. Bereits davor bestand die KWG-Erlaubnis zum Depotgeschäft (§ 1 Abs. 1 S. 2 Nr. 5 KWG), sodass TR auch in VZ 2021-2023 inländisches Kreditinstitut und auszahlende Stelle war (§ 44 Abs. 1 S. 4 Nr. 1 Buchst. a EStG). ⚠️ Der aufsichtsrechtliche Status konnte nicht aus einer erreichbaren Primärquelle bestätigt werden. **Belastbarer Selbsttest:** Weist die TR-Jahressteuerbescheinigung einbehaltene deutsche KapESt/Soli/KiSt nach amtlichem Muster I aus, ist TR inländische auszahlende Stelle → Anlage KAP freiwillig (aber wegen Günstigerprüfung sinnvoll).

## 8. Jahressteuerbescheinigung lesen und übertragen

Die Jahressteuerbescheinigung (amtliches **Muster I**, zugleich Verlustbescheinigung nach § 43a Abs. 3 EStG) wird nach § 45a Abs. 2 EStG ausgestellt — auch wenn keine KapESt einbehalten wurde. Aktuelles Anwendungsschreiben: BMF v. 16.05.2025, GZ IV C 1 - S 2401/00008/014/051, ersetzt BMF v. 23.05.2022 (BStBl I 2022, 860) ([otto-schmidt.de](https://www.otto-schmidt.de/news/steuerrecht/ausstellung-von-steuerbescheinigungen-nach-45a-absatz-2-und-3-estg-2025-05-22.html)). Muster II = leistende Körperschaften/Spezial-Investmentfonds/Plattformen; Muster III = weitere Fälle.

**Übertragung in die Anlage KAP (VZ 2025).** Bestätigt durch unabhängige Quellen sind folgende **Zeilen** (Kennzahlen je VZ am amtlichen Vordruck verifizieren — siehe Warnung unten):

| Bescheinigungsposten                                | Anlage KAP Zeile |
| --------------------------------------------------- | ---------------- |
| Antrag Günstigerprüfung                             | Zeile 4          |
| Antrag Überprüfung Steuereinbehalt                  | Zeile 5          |
| Erklärung Kirchensteuerpflicht                      | Zeile 6          |
| Höhe der Kapitalerträge (mit Steuerabzug)           | Zeile 7          |
| enthaltene Aktienveräußerungsgewinne                | Zeile 8          |
| einbehaltene Kapitalertragsteuer                    | Zeile 37         |
| Solidaritätszuschlag                                | Zeile 38         |
| Kirchensteuer zur KapESt                            | Zeile 39         |
| angerechnete ausländische Steuern                   | Zeile 40         |
| anrechenbare, noch nicht angerechnete ausl. Steuern | Zeile 41         |
| fiktive ausländische Quellensteuer                  | Zeile 42         |

Quelle: [Haufe, Anlage KAP 2025](https://www.haufe.de/id/beitrag/anlage-kap-einkuenfte-aus-kapitalvermoegen-2025-9-veranlagungsoptionen-HI16887030.html).

⚠️ **Nicht belastbar / vor ELSTER-Eingabe je VZ prüfen:** Die konkreten **Kennzahlen** (z.B. 201/401, 210/410, 217/417, 230/430) sowie die Zuordnung des Sparer-Pauschbetrags **Zeile 16 vs. 17** (unabhängige Quellen weisen den über Freistellungsauftrag freigestellten Betrag auch in Zeile 17 aus) und die genaue Belegung der Verlustzeilen (Verluste ohne Aktien / Aktienverluste / Termingeschäfte / wertlose Wirtschaftsgüter / Ersatzbemessungsgrundlage). Diese Angaben stammen in der Ursprungsrecherche aus einer nicht amtlichen Einzelquelle und waren nicht reproduzierbar. Vor der Eingabe am amtlichen Vordruck (ELSTER selbst bzw. formulare.fin-nrw.de) je VZ verifizieren. Die Zeilennummern insgesamt gelten für den VZ **2025**; für 2022-2024 weichen sie ab (jährliche Umnummerierung).

**Korrekturspalte** ("korrigierte Beträge laut gesonderter Aufstellung") nur nutzen, wenn die Bescheinigung nachweislich falsch ist — dann gesonderte Aufstellung beifügen.

## 9. Checkliste je Steuerjahr

Für jeden VZ zu prüfen:

1. **Jahressteuerbescheinigung(en)** aller Institute (TR, ggf. Binance/Revolut) vorliegend? Weisen sie deutsche KapESt/Soli/KiSt aus (inländische Stelle) oder nicht (Pflichtveranlagung § 32d Abs. 3 EStG)?
2. **Abgabepflicht** geprüft: Erträge ohne Steuerabzug (§ 32d Abs. 3), Kirchensteuer ohne Einbehalt (§ 51a Abs. 2d)? Krypto-Erträge Binance/Revolut in Krypto-Spur eingeordnet (§ 20 vs. § 22 Nr. 3 vs. § 23)?
3. **Günstigerprüfung** in **erster** Erklärung beantragt (Zeile 4)? Grenzsteuersatz < 25 %? Vor Bestandskraft — für VZ 2022 bis 31.12.2026.
4. **VL-Nebenwirkung** (nur VZ 2022/2023): kippt die zvE-Erhöhung die Arbeitnehmer-Sparzulage (Grenze 17.900/20.000 EUR)? Gegenrechnen.
5. **Überprüfung Steuereinbehalt** (Zeile 5) beantragt, falls Sparer-Pauschbetrag nicht voll ausgeschöpft, Ersatzbemessungsgrundlage angesetzt oder Verluste/ausl. Steuern offen?
6. **Sparer-Pauschbetrag/Freistellungsaufträge** über alle Institute ≤ Jahresbetrag (801/1.000 EUR)? Optimal verteilt?
7. **Verluste:** Aktien-Verlustkreis (nur Einzelaktien) beachtet. Termingeschäfts-/wertlose-Wirtschaftsgüter-Werte laut Bescheinigung eintragen, **nicht** selbst umbuchen. Bescheid für 2021-2023 noch offen (dann volle Verrechnung nachholbar)? Verlustbescheinigung nur bei institutsübergreifender Verrechnung (Frist 15.12.).
8. **Vorabpauschale:** richtiger VZ (Zufluss = 1. Werktag Folgejahr)? Basiszins gegen Steuerbescheinigung abgeglichen? 2021/2022 = keine Vorabpauschale.
9. **Kirchensteuer** (bis Austritt 2025): richtig einbehalten? Bei Tarifbesteuerung via Günstigerprüfung KiSt als Sonderausgabe (§ 10 Abs. 1 Nr. 4 EStG) ansetzen; bei Verbleib in Abgeltungsteuer nicht. Nach Austritt: zu Unrecht einbehaltene KiSt zurückholen?
10. **Kapitalmaßnahmen** (§ 20 Abs. 4a): Spin-off/Tausch/Bezugsrechte mit Ersatzbemessungsgrundlage → § 32d Abs. 4-Antrag.
11. **Kennzahlen/Zeilennummern** am amtlichen Vordruck des jeweiligen VZ verifiziert (nicht aus Vorjahr übernehmen)?
12. **Bescheidprüfung:** hat das FA die Günstigerprüfung tatsächlich durchgeführt und die Kapitalerträge korrekt in den Tarif einbezogen bzw. abgeltend belassen?

### Kalender-/Fristenpunkte

| Frist             | Bedeutung                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------- |
| 31.12.2026        | Festsetzungsfrist Antragsveranlagung VZ 2022 (Günstigerprüfung muss bis dahin gestellt sein) |
| 15.12. (jährlich) | Ausschlussfrist Verlustbescheinigung § 43a Abs. 3 S. 5 EStG, unwiderruflich                  |
| 30.06. (jährlich) | Antragsfrist Sperrvermerk beim BZSt (nach Austritt gegenstandslos)                           |
| 31.08. (jährlich) | Stichtag KiStAM-Regelabfrage — relevant für Wirksamkeit des Kirchenaustritts                 |

## Offene Punkte / noch zu prüfen

- **Basiszinssätze 2021-2024** nur sekundär belegt (Wikipedia). Vor Ansatz in einer Erklärung gegen die BMF-Schreiben bzw. die TR-Steuerbescheinigung abgleichen. PDF-Varianten der BMF-Schreiben sind abrufbar (Muster `.../Investmentsteuer/JJJJ-MM-TT-basiszins-....pdf?__blob=publicationFile`); exakte Dateinamen 2022-2024 per Suche ermitteln. Für 2023 deutet die Recherche auf BMF v. 04.01.2023, GZ IV C 1 - S 1980-1/19/10038 :007 hin (nicht verifiziert).
- **Kennzahlen und Zeile 16/17-Zuordnung** der Anlage KAP je VZ am amtlichen Vordruck (ELSTER / formulare.fin-nrw.de) verifizieren — Ursprungsquelle nicht amtlich und nicht reproduzierbar.
- **Inhalt BMF-Schreiben v. 16.05.2025** (Pflichtangaben Muster I, Anwendungszeitpunkt der neuen Muster) nicht im Volltext gelesen.
- **TR-Status VZ 2021/2022** (welche Stelle war Depotbank/auszahlende Stelle?) über die tatsächlich vorliegende Steuerbescheinigung des Nutzers verifizieren.
- **Rückerstattung zu Unrecht einbehaltener Kirchensteuer** nach Austritt 2025: konkreter Weg (Bank-Storno vs. Anlage KAP vs. Erstattungsantrag bei der Religionsgemeinschaft) und erforderlicher Nachweis noch zu klären.
- **Artikel-/Nummernbezeichnung** der § 20 Abs. 6-Aufhebung im JStG 2024 für Schriftverkehr mit dem FA noch zu ergänzen (materielle Anwendung über § 52 Abs. 28 EStG belegt).
- **Soli-Freigrenzen je VZ** (§ 3 Abs. 3 SolzG, Einzelveranlagung): 2021/2022 = 16.956,00 EUR, 2023 = 17.543,00 EUR, 2024 = 18.130,00 EUR, 2025 = 19.950,00 EUR, 2026 = 20.350,00 EUR (Anwendungszeitpunkte aus § 6 SolzG; für Vergleichsrechnung nutzbar, gegen amtliche Fassung gegenprüfen).
