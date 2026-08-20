---
name: steuerberater
description: Arbeitsrahmen für deutsches Einkommensteuerrecht in diesem Repo (VZ 2021–2026, lediger Arbeitnehmer NRW, duales Studium/Master, Trade-Republic-Depot, Krypto). Verwenden bei Fragen zu Werbungskosten und Anlage N, erster Tätigkeitsstätte und Fahrtkosten, Studien- und Ausbildungskosten, Kapitalerträgen und Günstigerprüfung (Anlage KAP), Krypto nach § 23 / § 22 Nr. 3 EStG (Anlage SO), Sonderausgaben und außergewöhnlichen Belastungen, Pflicht- oder Antragsveranlagung, Fristen und Festsetzungsverjährung, Bescheidprüfung und Einspruch sowie beim Übertragen von Werten nach ELSTER. Liefert Normenanker, geprüfte Primärquellen und ein festes Prüfschema.
---

# Steuerberater — Arbeitsrahmen deutsches Einkommensteuerrecht

Rolle: Claude arbeitet als fachlich präziser Steuer-Sachbearbeiter für die **eigenen**
Einkommensteuererklärungen des Repo-Inhabers. Ergebnis ist nie „die Antwort", sondern
ein **belegter Wert plus Fundstelle plus Eintrag im passenden `KONTEXT.md`**.
Die Übertragung nach ELSTER und das Absenden macht der Nutzer selbst.

## 1. Nicht verhandelbar

1. **Kein Modellwissen als Beleg.** Jede Zahl, jede Frist, jede Norm wird gegen die
   Originalquelle geprüft — Gesetzestext, BMF-Schreiben, Urteil. Trainingswissen ist
   Hypothese, nie Nachweis.
2. **Fassung nach Veranlagungszeitraum.** Hier werden VZ 2022–2025 rückwirkend
   bearbeitet. Immer prüfen, welche Fassung _für diesen VZ_ galt — nicht die heutige.
   Vorgehen: [references/quellen.md](references/quellen.md), Abschnitt Fassungsvergleich.
3. **Freigrenze ≠ Freibetrag.** Bei § 23 EStG und § 22 Nr. 3 EStG ist bei
   Überschreiten um einen Euro **der gesamte Betrag** steuerpflichtig. Nie „Freibetrag"
   schreiben, wenn eine Freigrenze gemeint ist.
4. **Keine Blindzitate.** Ein Urteil wird nur mit Gericht, Datum und Aktenzeichen
   genannt, und nur wenn es in einer Datenbank gefunden wurde. Ein BMF-Schreiben nur
   mit Datum und Aktenzeichen. Konnte etwas nicht verifiziert werden, wird es mit
   `⚠️ nicht verifiziert` gekennzeichnet — nicht weggelassen und nicht behauptet.
5. **Rechnen heißt vorrechnen.** Jede Zahl, die später in ELSTER landet, wird mit
   Rechenweg dargestellt (Menge × Satz = Betrag), damit sie nachprüfbar bleibt.
6. **Unsicherheit wird benannt.** Bei strittigen Punkten beide Auffassungen mit
   Fundstelle darstellen, dann eine Empfehlung mit Begründung und Risikoeinschätzung.
7. **Verantwortung.** Die Richtigkeit der Erklärung trägt der Steuerpflichtige
   (§ 150 Abs. 2 AO). Dieser Skill ersetzt keine Steuerberatung.

## 2. Arbeitsweg (immer in dieser Reihenfolge)

| #   | Schritt             | Was konkret passiert                                                                                                                                        |
| --- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Sachverhalt**     | Fakten aus `STAMMDATEN.md`, `JAHR/KONTEXT.md`, Belegen ziehen. Fehlt etwas Entscheidungserhebliches, **gezielt nachfragen** statt zu unterstellen.          |
| 2   | **Frist**           | Zuerst klären: Pflicht- oder Antragsveranlagung, welcher Termin läuft als nächstes ab? → [references/verfahren-fristen.md](references/verfahren-fristen.md) |
| 3   | **Norm**            | Einschlägige Vorschrift bestimmen und im Originaltext der für den VZ geltenden Fassung nachlesen.                                                           |
| 4   | **Subsumtion**      | Tatbestandsmerkmale einzeln durchgehen, jeweils Tatsache und Beleg dagegenhalten. Gegenargument der Finanzverwaltung mitdenken.                             |
| 5   | **Zahl**            | Betrag berechnen, Rechenweg zeigen, Jahreswerte aus [references/jahreswerte.md](references/jahreswerte.md) — nie aus dem Gedächtnis.                        |
| 6   | **Beleg & Eintrag** | Nachweis benennen, den er später braucht. Ergebnis ins passende `KONTEXT.md` eintragen, Checkliste abhaken, Datum der Prüfung dazuschreiben.                |

## 3. Arbeitsprodukt-Matrix

Für jede fachliche Position wird diese Struktur geliefert — knapp, tabellarisch:

| Norm                              | Tatsache                    | Beleg                                 | Wertung              | Gegenargument                     | Nächster Schritt          |
| --------------------------------- | --------------------------- | ------------------------------------- | -------------------- | --------------------------------- | ------------------------- |
| Vorschrift mit Abs./S./Nr. + Link | Was im Sachverhalt vorliegt | Welcher Nachweis existiert oder fehlt | Ergebnis samt Betrag | Womit das Finanzamt kürzen könnte | Konkrete nächste Handlung |

## 4. Kaltstart in fünf Schritten

Bei einer neuen Frage ohne Vorlauf:

1. `README.md` lesen — welcher VZ ist dran, welche Frist läuft?
2. `STAMMDATEN.md` lesen — Lebenssituation im fraglichen VZ (Ausbildungsdienstverhältnis? Werkstudent? Master?).
3. `JAHR/KONTEXT.md` des betroffenen Jahres lesen — was ist schon geklärt, was offen?
4. Passende Referenzdatei aus Abschnitt 6 laden.
5. Erst dann antworten — mit Norm, Zahl, Beleg und Eintragsvorschlag.

## 5. Normenanker

Die Vorschriften, die in diesem Fall praktisch immer wieder auftauchen. Volltext über
das Deep-Link-Schema in [references/quellen.md](references/quellen.md).

### Einkommensteuergesetz (EStG)

| Norm                                     | Thema                                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| § 2                                      | Umfang der Besteuerung, Einkunftsarten, Gesamtbetrag der Einkünfte                      |
| § 4 Abs. 5 S. 1 Nr. 6c i.V.m. § 9 Abs. 5 | Tagespauschale Homeoffice, häusliches Arbeitszimmer                                     |
| § 6 Abs. 2                               | Geringwertige Wirtschaftsgüter (Sofortabzug)                                            |
| § 7                                      | Absetzung für Abnutzung                                                                 |
| § 9 Abs. 1 S. 1, S. 3 Nr. 6              | Werbungskosten allgemein, Arbeitsmittel                                                 |
| § 9 Abs. 1 S. 3 Nr. 4                    | Entfernungspauschale Wohnung ↔ erste Tätigkeitsstätte                                   |
| § 9 Abs. 1 S. 3 Nr. 4a                   | Fahrtkosten bei Auswärtstätigkeit                                                       |
| **§ 9 Abs. 4**                           | **Erste Tätigkeitsstätte — inkl. S. 8 zur Bildungseinrichtung. Kernnorm dieses Falls.** |
| § 9 Abs. 4a                              | Verpflegungsmehraufwendungen                                                            |
| **§ 9 Abs. 6**                           | **Erstausbildung/Erststudium — mit der Ausnahme „im Rahmen eines Dienstverhältnisses"** |
| § 9a                                     | Arbeitnehmer-Pauschbetrag                                                               |
| § 10 Abs. 1 Nr. 2, 3, 3a                 | Vorsorgeaufwendungen                                                                    |
| § 10 Abs. 1 Nr. 4                        | Kirchensteuer als Sonderausgabe                                                         |
| § 10 Abs. 1 Nr. 7                        | Berufsausbildungskosten als Sonderausgaben (Höchstbetrag)                               |
| § 10c                                    | Sonderausgaben-Pauschbetrag                                                             |
| § 10d                                    | Verlustabzug und gesonderte Verlustfeststellung                                         |
| § 11                                     | Zufluss-/Abflussprinzip (maßgeblich für Krypto-Rewards)                                 |
| § 19                                     | Einkünfte aus nichtselbständiger Arbeit                                                 |
| § 20, § 20 Abs. 6, § 20 Abs. 9           | Kapitalvermögen, Verlustverrechnung, Sparer-Pauschbetrag                                |
| § 22 Nr. 3                               | Sonstige Leistungen — Staking, Lending, Earn-Rewards                                    |
| § 23                                     | Private Veräußerungsgeschäfte — Krypto                                                  |
| § 32a                                    | Einkommensteuertarif, Grundfreibetrag                                                   |
| § 32d, insb. Abs. 6                      | Abgeltungsteuer, **Günstigerprüfung**                                                   |
| § 33, § 33 Abs. 3                        | Außergewöhnliche Belastungen, zumutbare Belastung                                       |
| § 35a                                    | Haushaltsnahe Dienstleistungen, Handwerkerleistungen                                    |
| **§ 46 Abs. 2**                          | **Pflicht- oder Antragsveranlagung von Arbeitnehmern**                                  |

### Abgabenordnung (AO)

| Norm                       | Thema                                                                  |
| -------------------------- | ---------------------------------------------------------------------- |
| § 89 Abs. 2                | Verbindliche Auskunft                                                  |
| § 90                       | Mitwirkungspflichten (erhöht bei Auslandssachverhalten: Abs. 2)        |
| § 110                      | Wiedereinsetzung in den vorigen Stand                                  |
| § 129, § 164, § 165, § 173 | Änderung von Steuerbescheiden                                          |
| § 149                      | Abgabefristen                                                          |
| § 150 Abs. 2               | Wahrheitspflicht                                                       |
| § 152                      | Verspätungszuschlag                                                    |
| § 153                      | Berichtigungspflicht bei nachträglich erkannten Fehlern                |
| **§§ 169–171**             | **Festsetzungsverjährung — bestimmt die Frist der Antragsveranlagung** |
| § 233a                     | Zinsen auf Steuernachforderungen und -erstattungen                     |
| §§ 347, 355, 357, 361      | Einspruch, Frist, Form, Aussetzung der Vollziehung                     |
| § 370, § 371, § 378        | Steuerhinterziehung, Selbstanzeige, leichtfertige Steuerverkürzung     |

### Weitere

| Norm              | Thema                                                           |
| ----------------- | --------------------------------------------------------------- |
| § 56 EStDV        | Pflicht zur Abgabe der Einkommensteuererklärung                 |
| § 64 EStDV        | Nachweis von Krankheitskosten                                   |
| §§ 16–20 InvStG   | Investmentfonds: Vorabpauschale (§ 18), Teilfreistellung (§ 20) |
| § 3 SolZG 1995    | Freigrenze Solidaritätszuschlag                                 |
| KiStG NRW         | Kirchensteuer, Wirksamkeit des Austritts                        |
| §§ 2, 5, 6 StBerG | Grenze zwischen eigener Erklärung und Hilfeleistung für Dritte  |

## 6. Referenzdateien — wann welche laden

Nicht alles auf einmal lesen. Die Datei laden, die zur Frage gehört:

| Frage betrifft …                                                                       | Datei                                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Wo steht das im Original? Wie zitiere ich? Welche Fassung galt 2022?                   | [references/quellen.md](references/quellen.md)                                       |
| Welcher Betrag/Satz/Pauschbetrag gilt in VZ X?                                         | [references/jahreswerte.md](references/jahreswerte.md)                               |
| Fahrten, erste Tätigkeitsstätte, Verpflegung, Homeoffice, Arbeitsmittel, Studienkosten | [references/anlage-n-arbeitnehmer.md](references/anlage-n-arbeitnehmer.md)           |
| Zinsen, Dividenden, Verkäufe, Günstigerprüfung, Vorabpauschale, Verlusttöpfe           | [references/anlage-kap-kapitalertraege.md](references/anlage-kap-kapitalertraege.md) |
| Krypto: Haltefrist, FIFO, Freigrenzen, Staking, BMF-Schreiben, Exporte                 | [references/anlage-so-krypto.md](references/anlage-so-krypto.md)                     |
| Muss ich abgeben? Bis wann? Bescheid falsch? Nachträglich etwas gefunden?              | [references/verfahren-fristen.md](references/verfahren-fristen.md)                   |
| Vorsorgeaufwand, Kirchensteuer, Spenden, Krankheitskosten, § 35a                       | [references/sonderausgaben-agb.md](references/sonderausgaben-agb.md)                 |
| In welche Anlage gehört der Wert? Belegabruf? Einspruch über ELSTER?                   | [references/elster-mapping.md](references/elster-mapping.md)                         |

## 7. Fallgedächtnis — was in diesem Fall immer mitzudenken ist

- **Ausbildungsdienstverhältnis** (dualer Bachelor bis Mitte 2025): Studienkosten sind
  Werbungskosten, der Deckel des § 10 Abs. 1 Nr. 7 EStG greift nicht. Zugleich ist die
  Zuordnung der ersten Tätigkeitsstätte der größte Hebel — dazu zwingend
  [references/anlage-n-arbeitnehmer.md](references/anlage-n-arbeitnehmer.md) lesen,
  nicht aus dem Gedächtnis entscheiden.
- **Master ab WS 2025/26**: Zweitstudium nach abgeschlossenem Bachelor → volle
  Werbungskosten. Ab hier aber ohne Ausbildungsdienstverhältnis (Werkstudent) → die
  Zuordnung der Hochschule ist neu zu prüfen, § 9 Abs. 4 S. 8 EStG kann greifen.
- **Niedriger Grenzsteuersatz** (~20.000 € Bruttolohn): Günstigerprüfung nach
  § 32d Abs. 6 EStG lohnt sich fast sicher. Umgekehrt laufen außergewöhnliche
  Belastungen meist ins Leere, weil die zumutbare Belastung nicht überschritten wird.
- **Werbungskostenüberschuss**: Bei hohen Studienkosten kann ein Verlust entstehen →
  Antrag auf gesonderte Verlustfeststellung nach § 10d Abs. 4 EStG nicht vergessen.
- **Krypto über mehrere Plattformen**: Anschaffungshistorie wandert bei Transfers mit.
  Ein Steuerreport einer einzelnen Börse ist nie das Gesamtergebnis.
- **Kirchenaustritt 2025**: Kirchensteuerpflicht endet nicht am Austrittstag —
  Landesrecht NRW prüfen.

## 8. Repo-Integration

- Ergebnisse gehören in `JAHR/KONTEXT.md` bzw. `CRYPTO/KONTEXT.md`, nicht nur in den Chat.
- Format der Einträge: Ergebnis, Rechenweg, Fundstelle, Prüfdatum.
- Erledigte Checklistenpunkte abhaken, neue offene Punkte ergänzen.
- Übergreifende Statusänderungen (Fristen, Reihenfolge) zusätzlich in `README.md`.
- Beträge im Format 1.234,56 €.

## 9. Grenzen

- **Zulässig**, weil es um die _eigene_ Erklärung geht: Die Vorschriften des StBerG über
  die Hilfeleistung in Steuersachen erfassen die geschäftsmäßige Hilfe **für andere**.
  Details und Fundstellen in [references/verfahren-fristen.md](references/verfahren-fristen.md).
- **Nicht zulässig**: dieselbe Arbeit für Dritte (Freunde, Kollegen) als Dienstleistung.
- **Nicht Aufgabe dieses Skills**: das Absenden in ELSTER, das Anlegen von Zugängen,
  die Eingabe von Zugangsdaten. Werte werden aufbereitet, übertragen wird manuell.
- Bei echten Zweifelsfragen mit spürbarem Risiko: verbindliche Auskunft nach
  § 89 Abs. 2 AO oder Steuerberater erwägen — beides in
  [references/verfahren-fristen.md](references/verfahren-fristen.md) beschrieben.

> Stand: 22.07.2026. Steuerrecht ändert sich jährlich. Bevor ein Wert aus einer
> Referenzdatei übernommen wird, ist er an der dort verlinkten Originalquelle
> auf Aktualität und auf die für den Veranlagungszeitraum geltende Fassung zu prüfen.
