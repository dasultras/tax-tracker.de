# Steuererklärung

Welche Angaben der Hauptvordruck **ESt 1 A** („Einkommensteuererklärung unbeschränkte Steuerpflicht") verlangt, und welche davon der Nutzer **nicht über die KI** eingeben soll.

> Quelle der Feldliste: die amtlichen Vordrucke ESt 1 A [2022](https://support.crewlife.aero/hc/de/article_attachments/13075461649692), [2023](https://support.crewlife.aero/hc/de/article_attachments/13075148570268), [2024](https://support.crewlife.aero/hc/de/article_attachments/18356286741276) und [2025](https://www.schwaebisch-hall.de/content/dam/dambsh/bsh/foerderungen/bausparförderung/arbeitnehmersparzulage/ESt_1_A_2025.pdf) (BMF, Herausgeber-Metadaten geprüft; die Dateien liegen bei Drittanbietern, nicht bei elster.de) sowie die [ELSTER-Anleitung ESt 2025](https://www.elster.de/eportal/helpGlobal?themaGlobal=help_est_ufa_10_2025). Zeilennummern wurden an den gerenderten Seiten abgelesen, nicht nur am Text.
>
> Für Kennzahlen und Personenfelder der Anlagen dient die **Schema-Dokumentation aus dem ERiC-SDK 44.3.6.0** (`docs/Elster/ERiC-44.3.6.0/Dokumentation/Datenarten/ElsterErklaerung/ESt/SchemaDokumentation/E10-2022…2025.html`). Für den Anleitungstext der Zeilen 8–17 und der Mobilitätsprämie dient die [amtliche Anleitung 2025 (Finanzamt Rente im Ausland, komplett)](https://www.finanzamt-rente-im-ausland.de/export/sites/fmria/de/.galleries/formulare/Formulare-2025-Einkommensteuer/ESt-1_A_2025-RiA-komplett.pdf). Recherche: 15.10.2026.
>
> **Zeilennummern sind nur Orientierung für diese Doku. In der App kommen sie nicht vor.**

## Datenklassen

Für die Zuordnung in den Feldlisten gelten die [Datenklassen und Sicherheitsgrenzen](../Datenmodell.md#1-datenklassen--sicherheitsgrenzen).

## Initiale Daten

- Kalenderjahr (Veranlagungszeitraum) – C
- Haushalt
  - Steuernummer – B
    - Land: NRW
    - Steuernummer
  - Steuerprofil – B
    - Person
  - Adresse, Telefon – B
    - Adresszusatz
    - Straße
    - Hausnummer
    - Zusatz
    - Postleitzahl
    - Ort/Sitz
    - Staat

## Hauptvordruck ESt 1 A

Der Vordruck bündelt vier Erklärungen plus Mobilitätsprämie. Auf der Startseite wählt der Nutzer die gewünschten aus (im Schema: `ESt1A/Art_Erkl`):

| Feldkennung | Auswahl                                                        | Zeile (2025) | Für den Fall                                                                         |
| ----------- | -------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------ |
| `E0100001`  | Einkommensteuererklärung (Antrag auf Veranlagung)              | 1            | immer                                                                                |
| `E0100002`  | Festsetzung der Arbeitnehmer-Sparzulage                        | 1            | nur bei VL-Bescheinigung                                                             |
| `E0100009`  | Erklärung zur Festsetzung der Kirchensteuer auf Kapitalerträge | 2            | nur wenn kirchensteuerpflichtig und Kapitalerträge ohne KiSt-Abzug                   |
| `E0100003`  | Erklärung zur Feststellung des verbleibenden Verlustvortrags   | 2            | bei Werbungskostenüberschuss, z. B. im Studium                                       |
| `E0100302`  | Festsetzung der Mobilitätsprämie                               | 3            | nur unter engen Voraussetzungen, siehe [Mobilitätsprämie](#mobilitätsprämie-zeile-3) |

### Felder des Hauptvordrucks

Die **Feldkennung** ist der Schlüssel, mit dem ERiC arbeitet: jedes Feld steht im XML unter einem festen Pfad, z. B. `/ESt1A/Allg/BV/E0102102` für die IBAN. Die Beschriftung stammt aus der Schema-Doku 2025. Die **Zeile** steht nur zur Orientierung im Papiervordruck 2025 dabei; die App verwendet sie nicht.

| Feldkennung                        | Feld                                                                       | Klasse | Zeile (2025) | Hinweis                                                                                |
| ---------------------------------- | -------------------------------------------------------------------------- | ------ | ------------ | -------------------------------------------------------------------------------------- |
| `Vorsatz/StNr`                     | Steuernummer (13-stellig, ELSTER-Format)                                   | B      | 4            | kein E-Feld, steht im Vorsatz                                                          |
| –                                  | An das Finanzamt                                                           | B      | 5            | ergibt sich aus der Steuernummer                                                       |
| `E0100006`                         | Bei Wohnsitzwechsel: bisheriges Finanzamt                                  | B      | 6            |                                                                                        |
| `E0100008`                         | Telefonische Rückfragen tagsüber unter Nummer                              | B      | 7            | freiwillig                                                                             |
| `E0100081`                         | Identifikationsnummer                                                      | B      | 8            |                                                                                        |
| `E0100401`                         | Geburtsdatum                                                               | B      | 8            |                                                                                        |
| `E0100804`                         | im Sterbefall: Sterbedatum                                                 | –      | 8            | ab 2023                                                                                |
| `E0100201`                         | Name                                                                       | B      | 9            |                                                                                        |
| `E0100301`                         | Vorname                                                                    | B      | 10           |                                                                                        |
| `E0101004`                         | Titel, akademischer Grad                                                   | B      | 11           |                                                                                        |
| `E0100402`                         | Religion am 31.12. (elektronisch: ganzjährige Religion)                    | B      | 11           | entfällt bei Änderung im Jahr; bis 2024 nur „Religion"                                 |
| `E0101105`                         | Änderung der Religion im Jahr                                              | B      | 12           | ab 2024                                                                                |
| `E0100403`                         | Ausgeübter Beruf                                                           | C      | 12           |                                                                                        |
| `E0101104`                         | Straße (derzeitige Adresse)                                                | B      | 13           |                                                                                        |
| `E0101206`, `E0101207`, `E0101301` | Hausnummer, Hausnummerzusatz, Adressergänzung                              | B      | 14           |                                                                                        |
| `E0100601`, `E0101405`             | Postleitzahl (Inland), Postleitzahl (Ausland)                              | B      | 15           |                                                                                        |
| `E0100602`                         | Wohnort                                                                    | B      | 16           |                                                                                        |
| `E0101403`                         | Staat (falls Anschrift im Ausland)                                         | B      | 17           |                                                                                        |
| `E0100701`–`E0100704`              | Familienstand: verheiratet / verwitwet / geschieden seit, dauernd getrennt | B      | 18           | bei Ledigen leer                                                                       |
| `E0101201`, `E0102602`, `E0101205` | Veranlagungsart: Zusammen-, Einzelveranlagung, Gütergemeinschaft           | –      | 19           | nur Ehegatten                                                                          |
| Typ `B` (`E0100082` …)             | Person B: Identität wie oben                                               | –      | 20–24        | nur Zusammenveranlagung                                                                |
| Typ `Abw_Anschr` (`E0102105` …)    | Person B: abweichende Anschrift                                            | –      | 25–29        | nur Zusammenveranlagung                                                                |
| `E0102102`                         | IBAN (inländisches Geldinstitut)                                           | B      | 30           |                                                                                        |
| `E0102603`                         | IBAN (ausländisches Geldinstitut)                                          | B      | 31           |                                                                                        |
| `E0102201`                         | BIC zur IBAN des ausländischen Geldinstituts                               | B      | 32           |                                                                                        |
| `E0101601`, `E0102402`, `E0101602` | Kontoinhaber: Person A, Person B oder Name                                 | B      | 33           |                                                                                        |
| `E0102002`                         | Es ist keine Bankverbindung vorhanden                                      | B      | –            | im Papiervordruck nicht sichtbar                                                       |
| `E0109109`                         | Antrag auf Festsetzung der Arbeitnehmer-Sparzulage                         | C      | 34           | Kz 17 / 18                                                                             |
| `E0104801`                         | Einkommensersatzleistungen mit Progressionsvorbehalt                       | C      | 35           | Kz 120 / 121                                                                           |
| `E0103910`                         | Vergleichbare Leistungen aus EU / EWR / Schweiz                            | C      | 36           | Kz 136 / 137                                                                           |
| `E0109814`, `E0109815`             | Ergänzende Angaben zur Steuererklärung                                     | C      | 37           | 2025 Kz 500 mit Auswahl `1`–`4`, bis 2024 Kz 175 „Ja"                                  |
| –                                  | Datum, Unterschrift                                                        | –      | 38           | entfällt bei Übermittlung über ELSTER                                                  |
| `E0110906`                         | Mitwirkung einer befugten Person (StBerG)                                  | C      | 39           |                                                                                        |
| Typ `Mitwirk` (`E0102401` …)       | Name, Adresse, Telefon, Mandantennummer der mitwirkenden Person            | B      | 40           |                                                                                        |
| `E0100410`–`E0100421`              | Religionszugehörigkeit je Monat (Abschnitt `Rel_Wechs`)                    | B      | –            | nicht im Papiervordruck, siehe [Religion im Austrittsjahr](#religion-im-austrittsjahr) |
| `E0100012`                         | Belege werden nachgereicht                                                 | C      | –            | nicht im Papiervordruck                                                                |

**Andere Jahre:**

- **2023 und 2024** haben dasselbe Layout wie 2025. Die Religionsänderung gibt es erst ab 2024, die Auswahl `1`–`4` bei den ergänzenden Angaben erst 2025.
- **2022** weicht ab. Seite 1: Beruf in Zeile 17, Adresse 12–16, Person B 19–28, Veranlagungsart 29. Seite 2: Bank 31–34, zusätzlich ein abweichender Bescheidempfänger in 35–41 (`E0101801`, `E0101901`, `E0102103`, `E0102502`, `E0102503`; ab 2023 über die Vollmachtsdatenbank), Sparzulage 42, Einkommensersatz 43–44, ergänzende Angaben 45, Mitwirkung 46, Unterschrift 47.
- Die Feldkennungen sind dagegen **weitgehend stabil**: Im Schema-Vergleich 2022 gegen 2025 (SDK 44.3.6.0) kommen im Hauptvordruck (`E0100…E0102…`) 96 verschiedene Felder vor, davon 87 in beiden Jahren. Alle Feldkennungen der Tabelle oben gibt es 2022–2025, außer `E0100804` (ab 2023) und `E0101105` (ab 2024).
- Die Zeilen wurden an den gerenderten Vordrucken abgelesen: Seite 1 aller vier Jahre und Seite 2 von 2022 und 2025 als Bild, Seite 2 von 2023 und 2024 aus dem PDF-Text.

### Wie ERiC mit Zeilen umgeht

- **Eingabe:** Das XML enthält nur Pfade und Feldkennungen, keine Zeilen.
- **Ausgabe:** Bei Fehlern und Hinweisen liefert `EricBearbeiteVorgang` je Meldung `Feldidentifikator`, `VordruckZeilennummer` und `Text`, jeweils passend zum Jahr. Im Test meldete der Beispieldatensatz 2020 die IBAN in „Zeile 31", also im älteren Layout.
- **Kein Mapping per API:** Unter den exportierten Funktionen in `ericapi.h` gibt es keine, die zu einer Feldkennung die Zeile oder Beschriftung liefert. Die Plugins kennen die Zuordnung intern; die Schema-Doku verweist mit Platzhaltern wie `$E0104801.Vordruckzeile$` darauf.
- **Beschriftungen:** stehen in der Schema-Doku (`xs:documentation` je Feld) und lassen sich je Jahr per Skript auslesen.
- **Auswahlwerte:** `EricGetAuswahlListen(datenartVersion, feldkennung)` liefert die erlaubten Werte eines Feldes als Text (noch nicht aufgerufen).
- **Jahresdokumentation:** Der Header verweist auf eine „Jahres-/Deltadokumentation". Sie liegt dem SDK nicht bei (siehe [ERiC.md](ERiC.md), Abschnitt Offen) und könnte das vollständige Mapping enthalten. ⚠️ nicht geprüft.

### Hinweise zu einzelnen Feldern

| Feld                             | Hinweis                                                                                                                                                                                                         |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Steuernummer                     | Bundesland wählen, Nummer eingeben. Das Finanzamt (Zeile 5) wird daraus ermittelt.                                                                                                                              |
| Identifikationsnummer            | 11-stellig.                                                                                                                                                                                                     |
| Religionsschlüssel               | Papier: `EV`, `RK`, `VD` (= nicht kirchensteuerpflichtig). Im XML Zahlencodes: `02`, `03`, `11` usw., siehe [Religion im Austrittsjahr](#religion-im-austrittsjahr). Art. 9 DSGVO.                              |
| Änderung der Religion            | `1` Austritt, `2` Wechsel, `3` Eintritt. Siehe [Religion im Austrittsjahr](#religion-im-austrittsjahr).                                                                                                         |
| IBAN                             | Erstattungen nur bargeldlos. „Bitte stets angeben". Bei Abtretung stattdessen amtlicher Abtretungsvordruck.                                                                                                     |
| Ergänzende Angaben               | 2025: nur bei steuererheblichen Sachverhalten, die nicht erklärt werden konnten (`1`), bewusst abweichender Rechtsauffassung (`2`), vertiefter Prüfung (`3`) oder mehreren (`4`). Bis 2024 nur ein Ja-Kästchen. |
| Einkommensersatzleistungen       | ALG, Elterngeld, Krankengeld, Mutterschaftsgeld usw. Nur Beträge, die **nicht** in der Anlage N stehen (2025: Anlage N Zeile 20; 2023/2024: Zeile 23; 2022: Zeile 28).                                          |
| Mitwirkung einer befugten Person | Nur wenn ein Steuerberater oder Lohnsteuerhilfeverein mitgewirkt hat. Für die eigene Erklärung leer.                                                                                                            |
| Abweichender Bescheidempfänger   | Nur 2022. „Nur ausfüllen, wenn dem Finanzamt keine entsprechende Bekanntgabevollmacht vorliegt". Ab 2023 läuft das über die Vollmachtsdatenbank (ELSTER-Anleitung 2025).                                        |
| Unterschrift                     | Bei Übermittlung über ELSTER entfällt die eigenhändige Unterschrift.                                                                                                                                            |

## Mobilitätsprämie (Zeile 3)

Die App richtet sich an alle Arbeitnehmer, deshalb gehört die Mobilitätsprämie in den Standardablauf. Sie betrifft vor allem **Pendler über 20 km mit niedrigem Einkommen** (Auszubildende, Studenten, Teilzeit, Berufseinsteiger).

**Rechtsgrundlage:** §§ 101–109 EStG.

- [§ 101 EStG](https://www.gesetze-im-internet.de/estg/__101.html): Prämie neben der Entfernungspauschale ab dem **21. vollen Entfernungskilometer**. Bemessungsgrundlage sind die berücksichtigten Entfernungspauschalen, **begrenzt auf den Betrag, um den das zu versteuernde Einkommen den Grundfreibetrag unterschreitet**. Bei Arbeitnehmern nur, soweit Entfernungspauschalen und übrige Werbungskosten zusammen den **Arbeitnehmer-Pauschbetrag übersteigen**. Höhe: **14 %**.
- [§ 104 EStG](https://www.gesetze-im-internet.de/estg/__104.html): nur auf **Antrag** nach amtlichem Vordruck. Frist: bis zum Ende des vierten Kalenderjahres nach dem Jahr, in dem die Prämie entstanden ist.
- [§ 105 EStG](https://www.gesetze-im-internet.de/estg/__105.html): Festsetzung im Rahmen der Einkommensteuerveranlagung, **nur wenn mindestens 10 Euro**. Bei Arbeitnehmern gilt der Antrag zugleich als Antrag auf Veranlagung.

Das [Steueränderungsgesetz 2025](https://recht.bund.de/bgbl/1/2025/363/VO.html) hat die Befristung der Mobilitätsprämie aufgehoben. Ab 2026 beträgt die [Entfernungspauschale](https://www.gesetze-im-internet.de/estg/__9.html) 0,38 € ab dem ersten Kilometer. Für die Prämie zählen weiterhin nur die Kilometer ab dem 21. Kilometer.

**Verfahren** (amtliche Anleitung 2025):

- Kästchen in **Zeile 3** des Hauptvordrucks (`E0100302`) **und** die **Anlage Mobilitätsprämie** (`Mob`) einreichen.
- Die Anlage fragt nur den Antrag (`E0420401`) und die Einkunftsart ab: nichtselbständige Arbeit (`E0420501`) oder andere Einkünfte (`E0420601`). **Beträge stehen dort nicht.** Die Entfernungspauschale kommt aus der Anlage N, das zvE ergibt sich aus der Veranlagung. **Die Prämie berechnet das Finanzamt.**
- Frist für 2025: **31.12.2029** (Deckblatt der Anleitung 2025).

**Rechenregel** für eine Vorschau in der App, nach Fachliteratur ([Haufe, „Mobilitätsprämie / 2 Berechnung der Prämie"](https://www.haufe.de/id/beitrag/mobilitaetspraemie-2-berechnung-der-praemie-HI14325139.html); ein BMF-Schreiben mit amtlichem Rechenbeispiel habe ich nicht gefunden):

```
EP21     = Entfernungspauschale für die Kilometer ab dem 21. Kilometer (voller Satz, nicht nur der Erhöhungsbetrag)
Stufe 1  = min(EP21, max(0, Werbungskosten gesamt − Arbeitnehmer-Pauschbetrag))
Stufe 2  = min(Stufe 1, max(0, Grundfreibetrag − zvE))
Prämie   = 14 % × Stufe 2, festgesetzt nur ab 10,00 €
```

Rechenbeispiel (fiktiv): 30 km einfach, 200 Tage, keine weiteren Werbungskosten, VZ 2025.

- EP gesamt: 20 km × 0,30 € × 200 = 1.200,00 € plus 10 km × 0,38 € × 200 = 760,00 €, zusammen 1.960,00 €.
- Stufe 1: Werbungskosten 1.960,00 € − 1.230,00 € = 730,00 €, kleiner als EP21 (760,00 €), also 730,00 €.
- Stufe 2: bei zvE 11.500,00 € beträgt der Abstand zum Grundfreibetrag 12.096,00 € − 11.500,00 € = 596,00 €, also 596,00 €.
- Prämie: 596,00 € × 14 % = **83,44 €**.

Grundfreibetrag laut [jahreswerte.ts](../../packages/shared/src/steuer/jahreswerte.ts): 2022 10.347 €, 2023 10.908 €, 2024 11.784 €, 2025 12.096 €, 2026 12.348 €.

**Empfehlung für die App:**

- Bei einer Strecke **ab 21 km**, für die die Entfernungspauschale gilt (erste Tätigkeitsstätte, keine Auswärtstätigkeit), Zeile 3 und die Anlage Mobilitätsprämie setzen. Ob am Ende etwas herauskommt, entscheidet das Finanzamt. Einen Nachteil des Antrags kenne ich nicht, das ist aber eine Einschätzung, keine geprüfte Aussage.
- Die Vorschau nach der Rechenregel oben zeigt der Nutzerin oder dem Nutzer, ob sich der Antrag lohnt. Sie ist nur eine Schätzung, weil das zvE erst mit der Veranlagung feststeht.

## Mehrere Veranlagungsjahre

Unterstützt sind die Jahre 2022–2026. VZ 2021 ist als Antragsveranlagung nach vier Jahren abgelaufen (Frist 31.12.2025). VZ 2022 läuft am 31.12.2026 ab. Die Erklärung für 2026 lässt sich ab dem 1. Januar 2027 abgeben.

Für 2026 endet die [reguläre Frist](https://www.gesetze-im-internet.de/ao_1977/__149.html) ohne Beratung am 2. August 2027. Der 31. Juli ist ein Samstag, deshalb gilt [§ 108 Abs. 3 AO](https://www.gesetze-im-internet.de/ao_1977/__108.html). Für die freiwillige Abgabe gilt der 31. Dezember 2030 nach [§ 169 AO](https://www.gesetze-im-internet.de/ao_1977/__169.html) und [§ 170 AO](https://www.gesetze-im-internet.de/ao_1977/__170.html).

Der Abgleich mit E10-2026 und die lokale Prüfung mit ERiC 45.2.6.0 betreffen alle von der App genutzten Anlagen. Anlage N trennt Gewerkschaftsbeiträge von anderen Verbandsbeiträgen und weist Fortbildungszuschüsse gesondert aus. Anlage SO verlangt bei Kryptoverkäufen innerhalb der Jahresfrist auch die Verkaufspreise außerhalb der Frist. Wer keine solchen Verkäufe hatte, trägt in den Jahresangaben ausdrücklich 0 € ein.

Empfehlung für die Datenhaltung:

- Die [Feldlandkarte](../Datenmodell.md#3-vollständige-daten---feldlandkarte) ordnet semantische Schlüssel den ERiC-Feldkennungen zu.
  Die Kennungen sind über 2022–2026 weitgehend stabil.
- Die Zeile je Jahr liefert ERiC selbst in Fehlern und Hinweisen (siehe [Wie ERiC mit Zeilen umgeht](#wie-eric-mit-zeilen-umgeht)). Für Meldungen an den Nutzer ist keine eigene Zeilenpflege nötig.
- **Fachlich unterscheidet sich zwischen den Jahren wenig:** Religionsänderung ab 2024, Bescheidempfänger nur 2022, Ergänzende Angaben ab 2025. Der Rest der Stammdaten ist jahresübergreifend identisch und kann einmal erfasst und je Jahr übernommen werden.

## Religion im Austrittsjahr

**Papiervordruck** (amtliche Anleitung 2025, Zeilen 7–33): „Maßgebend für Ihre Eintragung in Zeile 11 und / oder 23 ist der Religionsschlüssel am 31. Dezember 2025. Hat sich Ihre Religionszugehörigkeit im Jahr 2025 durch Austritt, Wechsel oder Eintritt geändert, dann machen Sie bitte in den Zeilen 12 und / oder 24 entsprechende Angaben." Auf Papier also: Zeile 11 `VD`, Zeile 12 `1`.

**Elektronisch (ERiC) gilt etwas anderes.** Am Plugin 2025 (SDK 44.3.6.0) mit Testdatensätzen geprüft, 15.10.2026:

| Variante                                                    | Ergebnis                                                                                              |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `E0100402` = `11`, `E0101105` = `1`, keine Monate           | Fehler an `E0101105`: „Bitte geben Sie für jeden Monat die jeweilige Religionszugehörigkeit an."      |
| wie oben, plus Monatsfelder                                 | Fehler an `E0100402`: Jahresangabe und Monatsaufstellung „dürfen nicht gleichzeitig angegeben werden" |
| **`E0101105` = `1`, alle 12 Monatsfelder, kein `E0100402`** | **gültig**                                                                                            |
| nur 11 von 12 Monaten                                       | Fehler an `E0100410`: „für jeden Monat die entsprechende Religionszugehörigkeit anzugeben"            |
| Monate mit Wechsel, aber kein `E0101105`                    | Fehler an `E0101105`: Änderung muss dann auch erklärt werden                                          |
| `E0101105` = `1`, Monate ohne Wechsel                       | gültig (ERiC prüft das nicht)                                                                         |
| `E0101105` = `3` (Eintritt), Monate zeigen einen Austritt   | gültig (ERiC prüft das nicht)                                                                         |

Daraus folgt für die App:

- **Ganzjährig gleiche Religion:** nur `E0100402`.
- **Änderung im Jahr:** `E0101105` (`1` Austritt, `2` Wechsel, `3` Eintritt) **und** alle zwölf Monate in `ESt1A/Rel_Wechs` (`E0100410`–`E0100421`), **ohne** `E0100402`.
- Die Art der Änderung und die Monatswerte muss die App selbst stimmig halten, weil ERiC Widersprüche dort nicht erkennt.
- Im XML stehen **Zahlencodes**, nicht die Kürzel des Papiervordrucks: `11` = nicht kirchensteuerpflichtig (Papier: `VD`), `02` = evangelisch, `03` = römisch-katholisch, `04` = altkatholisch, `10` = Sonstige, weitere laut Schema (`Enum_Religionsschluessel_ab_VZ_2014_3`).

**Monatsregel für alle 16 Bundesländer (VZ 2022–2026)**

Der erste chronologische Profileintrag beschreibt den Bestand ab dem angegebenen Monat. Ein späterer Eintritt, Wiedereintritt, Austritt oder Konfessionswechsel wirkt sich ab dem Folgemonat auf die Monatswerte aus. Bei einem im März wirksamen Austritt bleibt die bisherige Religion bis einschließlich März bestehen. Ab April gilt `11`. Bei mehreren Änderungen im März zählt ab April die letzte, sodass ein Wiedereintritt im März keine Lücke erzeugt. Die Daten gehören zur Klasse B.

**Amtliche Rechtsgrundlagen**

- [BW – KiStG BW § 4 S. 1, §§ 25–26](https://www.landesrecht-bw.de/bsbw/document/jlr-NNLBW00007F08/part/X)
- [BY – KirchStG Art. 6 Abs. 3 Nr. 1, Abs. 4 Nr. 3–4](https://www.gesetze-bayern.de/Content/Document/BayKirchStG-6)
- [BE – KiStG BE § 2 Abs. 3, Abs. 4 Nr. 3–4](https://gesetze.berlin.de/bsbe/document/jlr-NNLBE00004D14/part/X)
- [BB – BbgKiStG § 2 Abs. 2, Abs. 3 Nr. 3–4](https://bravors.brandenburg.de/gesetze/bbgkistg)
- [HB – KiStG § 4 Abs. 2 S. 1–2, Abs. 3 Nr. 2](https://www.transparenz.bremen.de/sixcms/detail.php?gsid=bremen2014_tp.c.149240.de&template=00_html_to_pdf_d#page=4)
- [HH – HmbKiStG § 2 Abs. 2, Abs. 3 Buchst. c](https://www.landesrecht-hamburg.de/bsha/document/jlr-KiStGHAV2P2/part/X)
- [HE – KiStG HE § 5 Abs. 2 Nr. 1, Abs. 3 Nr. 3–4](https://www.rv.hessenrecht.hessen.de/bshe/document/jlr-NNLHE000051BF/part/X)
- [MV – KiStG M-V § 5 Abs. 1–2, § 6 Abs. 8 S. 2](https://www.landesrecht-mv.de/bsmv/document/jlr-NNLMV00007938/part/X)
- [NI – KiStRG § 3 Abs. 2–3](https://www.niedersachsen.de/download/182358/Nds._GVBl._Nr._11_2022_vom_29.03.2022_S._187-224.pdf#page=15)
- [NW – KiStG § 3 Abs. 1–2](https://recht.nrw.de/lrgv/gesetz/29112019-gesetz-ueber-die-erhebung-von-kirchensteuern-im-land-nordrhein-westfalen/)
- [RP – KiStG RP § 4 Abs. 2, Abs. 3 Nr. 3](https://landesrecht.rlp.de/bsrp/document/jlr-NNLRP00005F31/part/X)
- [SL – KiStG-Saar § 3 Abs. 2 Nr. 1, Abs. 3 Nr. 3–4](https://recht.saarland.de/bssl/document/jlr-NNLSL0000A023/part/X)
- [SN – SächsKiStG § 2 Abs. 2–3, § 3 Abs. 4–5](https://www.revosax.sachsen.de/vorschrift/4137)
- [ST – KiStG LSA § 2 Abs. 1–2](https://www.landesrecht.sachsen-anhalt.de/bsst/document/jlr-NNLST000041EA/part/X)
- [SH – KiStG SH § 4 Abs. 2, Abs. 3 Nr. 3](https://www.gesetze-rechtsprechung.sh.juris.de/bssh/document/jlr-NNLSH000032D7/part/X)
- [TH – ThürKiStG § 2 Abs. 2 S. 1–3 Nr. 3](https://landesrecht.thueringen.de/bsth/document/jlr-NNLTH00003E9E/part/X)

Nebenbei aus dem Test: ERiC meldet einen **Hinweis**, wenn Kirchensteuer laut Lohnsteuerbescheinigung angegeben ist, in der Anlage Sonderausgaben aber keine gezahlte Kirchensteuer steht (`E0107601`). Die App sollte die Kirchensteuer aus der Lohnsteuerbescheinigung deshalb automatisch in die Sonderausgaben übernehmen.

## Personenbezogene Felder in den Anlagen

Aus dem Schema 2025 (`E10-2025`) gelesen. Wurzelelemente sind die Anlagen: `ESt1A`, `SA` (Sonderausgaben), `AgB` (außergewöhnliche Belastungen), `HA_35a`, `EM_35c`, `Sonst`, `WA_ESt`, `ESt1A_U`, `Kind`, `L`, `Anl_34b`, `Anl_32c`, `G`, `Zins`, `S`, `N_GRE`, `N`, `N_DHH`, `N_AUS`, `KAP`, `KAP_BET`, `KAP_I`, `AUS`, `R`, `RAV_bAV`, `R_AUS`, `SO`, `V`, `V_FeWo`, `V_Sonstige`, `FW`, `VOR` (Vorsorgeaufwand), `AV`, `Mob`, `Vorsatz`. Welche Felder je Anlage personenbezogen sind, zeigt die Tabelle (Auswahl für Arbeitnehmer-Anlagen). Grundregel: **eigene und fremde Identifikationsmerkmale, Namen, Geburtsdaten, Anschriften, Gesundheits- und Behinderungsangaben sind Klasse B.** Die KI braucht davon nur „vorhanden / nicht vorhanden" und die Beträge.

| Anlage                                           | Personenbezogene Felder (Kennung)                                                                                                                                                                                                                                                                                                                                                                                     | Klasse           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| N                                                | Erste Tätigkeitsstätte: PLZ, Ort, Straße (`E0203501`); Behinderungsgrad ≥ 70 oder ≥ 50 mit Merkzeichen „G" (`E0203507`)                                                                                                                                                                                                                                                                                               | B                |
| N (Fahrten, Beträge)                             | Entfernung in km, Anzahl Tage, Beträge laut Lohnsteuerbescheinigung                                                                                                                                                                                                                                                                                                                                                   | C                |
| N-AUS (Zuordnung vermutet)                       | Staatsangehörigkeit(en) (`E2608301`), Arbeitgeber Name und Anschrift (`E2601201`, `E2601202`)                                                                                                                                                                                                                                                                                                                         | B                |
| Kind                                             | Name, Vorname, abweichender Familienname (`E0500107`/`E0500108`), Identifikationsnummer des Kindes (`E0500406`), Geburtsdatum (`E0500701`), abweichende Adresse, Anschrift (`E0504805`), Name/Geburtsdatum/Adresse des anderen Elternteils, Behinderung und Merkzeichen (`E0507302`, `E0507403`); Kinderbetreuung: Name und Anschrift des Dienstleisters (`E0506101`)                                                 | B                |
| AgB                                              | Behinderten-Pauschbetrag: Grad der Behinderung (`E0109708`), Merkzeichen Bl/TBl/H/G/aG (`E0109706`, `E0109707`); Pflege: Name, Anschrift, Geburtsdatum, Identifikationsnummer, Pflegegrad, Merkzeichen H der pflegebedürftigen Person (`E0110601`, `E0161506`, `E0161606`, `E0161808`); Unterhalt: Name, Geburtsdatum, Identifikationsnummer, Anschrift der unterstützten Person (`E0120201`, `E0120203`, `E0120211`) | B (Art. 9 DSGVO) |
| AgB (Beträge)                                    | Krankheitskosten, Pflegekosten als Summen                                                                                                                                                                                                                                                                                                                                                                             | C                |
| SA (Sonderausgaben)                              | Name, Geburtsdatum und Identifikationsnummer der empfangsberechtigten Person (Kinderbetreuung, Unterhalt: `E0103904`/`E0103905`, `E0181604`/`E0181701` u. a.); Spendenempfänger-Beschreibung                                                                                                                                                                                                                          | B                |
| VOR (Vorsorgeaufwand)                            | Name, Vorname, Geburtsdatum und Identifikationsnummer der mitversicherten Person (`E2003804`, `E2003904`); Vertragsnummern (`E2023301`, `E2024301`, Zuordnung vermutet)                                                                                                                                                                                                                                               | B                |
| KAP / KAP_BET                                    | Steuernummern von Beteiligungen; Kirchensteuer zur Kapitalertragsteuer als Betrag                                                                                                                                                                                                                                                                                                                                     | B / C            |
| V (Vermietung)                                   | Lage der Wohnung (`E0700407`)                                                                                                                                                                                                                                                                                                                                                                                         | B                |
| Zweitwohnung / Miteigentum (Anlage nicht belegt) | Straße, Hausnummer (`E0240401`), Miteigentümer: Name, Vorname, Geburtsdatum, Adresse, Steuernummer (`E0242401`)                                                                                                                                                                                                                                                                                                       | B                |
| Mob (Mobilitätsprämie)                           | Antrag und Art der Einkünfte (`E0420401`, `E0420501`, `E0420601`)                                                                                                                                                                                                                                                                                                                                                     | C                |
| Mitwirkung (im Hauptvordruck)                    | Name, Adresse, Telefon, Bearbeiterkennzeichen, Mandantennummer der mitwirkenden Person (`E0102401`–`E0102810`)                                                                                                                                                                                                                                                                                                        | B                |

Konsequenzen für die App:

- **Adressen von Arbeitgeber und Hochschule** braucht nur der Entfernungsrechner. Die KI bekommt die Entfernung in Kilometern und die Anzahl der Tage, nicht die Adresse.
- **Daten Dritter** (Kinder, Pflegebedürftige, Unterhaltene, Mitversicherte) sind doppelt sensibel, weil sie nicht vom Nutzer selbst stammen. Sie bleiben lokal, die KI sieht nur Betrag und Kategorie.
- **Gesundheitsdaten** (Grad der Behinderung, Merkzeichen, Pflegegrad, Krankheitskosten im Detail) fallen unter Art. 9 DSGVO und sollten ein eigenes Opt-in bekommen.
- Die Liste ist eine Auswahl, nicht alle 35 Wurzelelemente. Gesucht wurde mit Stichwörtern in der Feldbeschriftung (Name, Geburtsdatum, Identifikationsnummer, Anschrift, Behinderung, Vertragsnummer u. ä.). Persönliche Felder ohne solche Stichwörter können fehlen.
- Die Zuordnung Feld → Anlage stammt aus Elternelement und Beschriftung, nicht aus der Elementhierarchie des Schemas. Wo ich sie nur vermute, steht es in der Zeile. Wurzelelemente, die für Arbeitnehmer kaum eine Rolle spielen (Land- und Forstwirtschaft, Gewerbe, ausländische Einkünfte), habe ich nicht einzeln geprüft.

## Klasse A: nicht im Vordruck

Der Vordruck verlangt sie nicht, die Implementierung berührt sie aber:

- ELSTER-Zertifikat (`.pfx`), Zertifikatspasswort, Aktivierungscode
- Freischaltcode (nur für den Belegabruf von Daten Dritter)
- API-Keys und Wallet-Adressen von Krypto-Börsen. Für Anlage SO genügen Exporte (CSV).

## Zu klären

- [ ] Mobilitätsprämie: amtliches Rechenbeispiel (BMF-Schreiben) nicht gefunden. Die Vorschau-Formel beim ersten echten Bescheid gegen die Festsetzung prüfen.
