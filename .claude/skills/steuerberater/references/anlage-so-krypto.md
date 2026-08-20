# Anlage SO – Kryptowerte und private Veräußerungsgeschäfte

> Stand der Recherche: 22.07.2026. Steuerrecht ändert sich jährlich - vor Verwendung Aktualität an der verlinkten Originalquelle prüfen.

Maßgebliche Verwaltungsanweisung ist das [BMF-Schreiben v. 06.03.2025, IV C 1 - S 2256/00042/064/043 (PDF, 34 S., 106 Rz.)](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2), "Einzelfragen zur ertragsteuerrechtlichen Behandlung bestimmter Kryptowerte". Es fasst das [Vorgängerschreiben v. 10.05.2022, IV C 1 - S 2256/19/10003 :001, BStBl I 2022 S. 668 (PDF)](https://www.bundesfinanzministerium.de/Content/DE/Pressemitteilungen/Finanzpolitik/2022/05/2022-05-09-einzelfragen-zur-ertragsteuerrechtlichen-behandlung-von-virtuellen-waehrungen-und-von-sonstigen-token-bmf-schreiben.pdf?__blob=publicationFile&v=1) vollständig neu und ist nach Rz. 106 auf **alle offenen Fälle** anzuwenden, also auch auf VZ 2022, 2023 und 2024. Randnummern-Zitate (Rz.) beziehen sich, wenn nicht anders vermerkt, auf die Fassung 2025.

Bezug zum Fall: Kryptowerte auf Binance (ausländischer Betreiber), Trade Republic und Revolut; lediger Arbeitnehmer NRW, StKl 1, niedriger Grenzsteuersatz, Kirchenaustritt 2025. Offene VZ 2022-2025, Ausblick 2026.

---

## 1. Einordnung: § 23, § 22 Nr. 3 oder gar nicht steuerbar – Entscheidungsbaum

Kryptowerte sind "andere Wirtschaftsgüter" i.S.d. § 23 Abs. 1 S. 1 Nr. 2 EStG ([BFH v. 14.02.2023, IX R 3/22](https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/STRE202310057/); [BMF Rz. 31, 53](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Prüfreihenfolge für jeden Vorgang:

```
Vorgang mit Kryptowert
│
├─ 1. ZUFLUSS neuer Coins ohne Kauf?
│     (Staking-, Lending-, Earn-Reward; leistungsbedingter Airdrop)
│        └─► § 22 Nr. 3 EStG  – sonstige Leistung
│            Bewertung: Marktkurs im Zufluss-/Anschaffungszeitpunkt
│            Freigrenze: 256 EUR (quellenübergreifend)  [§ 22 Nr. 3 S. 2 EStG]
│            → dieser Wert wird zugleich zu ANSCHAFFUNGSKOSTEN (Stufe 2)
│
├─ 2. ENTGELTLICHER Erwerb / VERÄUSSERUNG innerhalb 1 Jahr?
│     Kauf gg. Euro, Tausch Krypto↔Krypto, Bezahlen mit Krypto, Verkauf,
│     spätere Veräußerung von Reward-Coins
│        ├─ Haltedauer ≤ 1 Jahr  ─► § 23 Abs. 1 S. 1 Nr. 2 EStG
│        │     Freigrenze: 600 EUR (bis VZ 2023) / 1.000 EUR (ab VZ 2024)
│        │     (Gesamtgewinn ALLER PVG des Jahres)
│        └─ Haltedauer > 1 Jahr  ─► NICHT steuerbar
│
└─ 3. Hard Fork als solche / rein zufälliger Airdrop / reines Halten
         └─► kein Zufluss-Tatbestand; Steuerpflicht erst bei späterer
             Veräußerung innerhalb Jahresfrist (§ 23)
```

Nicht steuerbar sind insbesondere: Veräußerung nach Ablauf der Jahresfrist; die Hard Fork selbst ([Rz. 67](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)); rein zufällige Airdrops ohne Leistungsbezug ([Rz. 72](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)); die Einlösung von Utility Token ([Rz. 79](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)); bloße Umbuchung zwischen eigenen Wallets (keine Veräußerung, aber dokumentationspflichtig, [Rz. 103](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

Achtung Sonderfall § 20 EStG: Bildet die Plattform Kryptowerte über Schuldverschreibungen/ETP ab, die eine Kapitalforderung i.S.d. § 20 Abs. 1 Nr. 7 EStG verkörpern, gilt Abgeltungsteuer **ohne** Jahresfrist-Privileg ([Rz. 86](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Für **Trade Republic** ist das nach eigener Support-Dokumentation nicht der Fall: dort werden echte Kryptowerte gehalten (Drittverwahrer), Besteuerung nach § 23 EStG, kein Steuerabzug durch TR, keine Verrechnung mit dem Sparerpauschbetrag; Krypto erscheint **nicht** in der Jahressteuerbescheinigung und ist separat in Anlage SO zu erklären ([TR-Support](https://support.traderepublic.com/de-de/432-Wie-werden-Crypto-versteuert)). Für **Revolut** ist ungeprüft, ob echte Kryptowerte übertragen werden oder ein synthetisches Produkt vorliegt (siehe Offene Punkte).

---

## 2. § 23 EStG im Detail

### 2.1 Anschaffung, Veräußerung, Tausch

Anschaffung = entgeltlicher Erwerb von Dritten; ausdrücklich auch der Tausch gegen staatliche Währung, Waren, Dienstleistungen oder andere Kryptowerte sowie die durch Lending und passives Staking erlangten Coins ([Rz. 54](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Spiegelbildlich ist jede entgeltliche Übertragung eine Veräußerung.

| Vorgang                                                       | § 23-Folge                                                                     | Fundstelle                                                                                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kauf Krypto gg. Euro                                          | Anschaffung                                                                    | Rz. 54                                                                                                                                                                                               |
| Verkauf Krypto gg. Euro                                       | Veräußerung, Erlös = vereinbarter Kaufpreis                                    | [Rz. 57](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)     |
| Tausch Krypto↔Krypto                                          | zugleich Veräußerung des hingegebenen **und** Anschaffung des erhaltenen Coins | [Rz. 54, 58](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2) |
| Bezahlen mit Krypto (Ware/Dienstleistung, z.B. Revolut-Karte) | Veräußerung; Erlös = in Euro vereinbartes Entgelt, sonst Marktkurs             | [Rz. 60](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)     |

**Tausch = Veräußerung** ist der häufigste Fehler in Krypto-Selbsterklärungen. Jeder Coin-zu-Coin-Tausch (z.B. BTC → ETH) löst ein steuerbares Veräußerungsgeschäft für den hingegebenen Coin aus und startet die Jahresfrist des erhaltenen Coins neu ([Rz. 55](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Gewinnermittlung beim Tausch: Veräußerungserlös des hingegebenen Coins = Marktkurs des **erlangten** Coins im Tauschzeitpunkt; ist dieser nicht ermittelbar, wird der Marktkurs des hingegebenen Coins nicht beanstandet. Derselbe Wert (zzgl. Anschaffungsnebenkosten) bildet die Anschaffungskosten des erhaltenen Coins ([Rz. 58, 59](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

Gewinn/Verlust = Veräußerungserlös − Anschaffungskosten − Werbungskosten ([Rz. 57](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Transaktionsgebühren beim Verkauf sind Werbungskosten und **auf steuerbare und nicht steuerbare** PVG aufzuteilen ([Rz. 59](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)) - Gebühren auf nach Ablauf der Jahresfrist verkaufte Coins sind nicht abziehbar (häufig übersehen).

### 2.2 Jahresfrist – taggenaue Berechnung, "365 Tage" ist irreführend

§ 23 Abs. 1 S. 1 Nr. 2 S. 1 EStG: steuerbar, wenn "der Zeitraum zwischen Anschaffung und Veräußerung nicht mehr als ein Jahr beträgt" ([§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html)). Es ist eine **Besitzzeitfrist**, keine Kalenderjahresfrist, und sie wird nach §§ 187 Abs. 1, 188 Abs. 2 BGB **taggenau als Jahresfrist** berechnet, nicht als Zählung von 365 Tagen:

- Fristbeginn: der auf den Anschaffungstag folgende Tag (§ 187 Abs. 1 BGB).
- Fristende: Ablauf des Tages im Folgejahr, der dem Anschaffungstag durch seine Zahl entspricht (§ 188 Abs. 2 BGB).
- Beispiel: Anschaffung 10.03.2024 → Jahresfrist läuft bis Ablauf 10.03.2025. Eine Veräußerung am 11.03.2025 ist nicht mehr steuerbar. Eine Veräußerung am 10.03.2025 liegt noch **innerhalb** der Frist (steuerbar).

Warum "365 Tage" (so oft in Steuerreports/Exporten ausgewiesen) irreführend ist: In einem Schaltjahr umfasst die Jahresfrist 366 Kalendertage; eine starre 365-Tage-Zählung würde in Schaltjahr-Konstellationen zu einem um einen Tag zu frühen Fristablauf und damit zu falschen Ergebnissen nahe der Grenze führen. Maßgeblich ist stets die kalendarische Jahresfrist, nicht die Tageszahl. Bei Grenzfällen daher immer taggenau nach BGB rechnen und die Report-Angabe "Haltedauer 365/366 Tage" nicht als Tatbestandsmerkmal übernehmen.

Zeitpunkte: Bei Handel über eine zentrale Plattform (CEX: Binance, Trade Republic, Revolut) sind die dort aufgezeichneten **Plattform-Zeitstempel** maßgeblich; bei DEX/Direkterwerb die Wallet-Zeitpunkte. Soll das schuldrechtliche Verpflichtungsgeschäft maßgeblich sein, ist der Vertragsabschluss durch geeignete Unterlagen nachzuweisen ([Rz. 55](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

### 2.3 Zehnjahresfrist und ihre Nichtanwendung

§ 23 Abs. 1 S. 1 Nr. 2 S. 4 EStG verlängert die Frist auf zehn Jahre "bei Wirtschaftsgütern ..., aus deren Nutzung als Einkunftsquelle zumindest in einem Kalenderjahr Einkünfte erzielt werden" ([§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html)). Dem Wortlaut nach könnte Staking/Lending die Haltefrist der eingesetzten Coins auf zehn Jahre strecken.

Die Finanzverwaltung wendet die Verlängerung **nicht** an: "Bei Currency oder Payment Token (vgl. Rn. 3) kommt die Verlängerung der Veräußerungsfrist nach § 23 Absatz 1 Satz 1 Nummer 2 Satz 4 EStG nicht zur Anwendung" ([Rz. 63](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Für BTC, ETH und vergleichbare Payment Token bleibt es bei einem Jahr. Einschränkungen:

- Es ist eine begünstigende **Verwaltungsauffassung**, keine gesetzliche Ausnahme - keine Bindungswirkung für Finanzgerichte.
- Sie gilt nur für **Currency/Payment Token**. Für Utility- und Security Token trifft das Schreiben keine ausdrückliche Aussage zur Zehnjahresfrist (offen).
- Die inhaltlich entsprechende, aber **nicht wortgleiche** Vorgängerregelung stand in BMF v. 10.05.2022 Rz. 63 ("Bei virtuellen Währungen ..."). Praktisch für BTC/ETH ohne Unterschied. Da Rz. 63 der Fassung 2025 nach Rz. 106 auf alle offenen Fälle anzuwenden ist, ist für VZ 2022-2024 die Fassung 2025 maßgeblich.

### 2.4 FIFO, Durchschnittsmethode und wallet-/börsenbezogene Betrachtung

Der gesetzliche FIFO-Zwang in § 23 Abs. 1 S. 1 Nr. 2 S. 3 EStG gilt nur für "gleichartige Fremdwährungsbeträge" ([dejure § 23](https://dejure.org/gesetze/EStG/23.html)). Kryptowerte sind **keine** Fremdwährung; FIFO folgt für sie **nicht** aus dem Gesetz, sondern nur aus der Verwaltungs-Vereinfachung ([Rz. 61](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Rechtsgrundlage der Wertermittlung ist die Durchschnittsmethode (BFH v. 24.11.1993, X R 49/90, BStBl II 1994 S. 591). System nach Rz. 61 in Stufen:

1. **Grundsatz = Einzelbetrachtung**: Zuordnung der konkret veräußerten Einheit zu ihrem konkreten Anschaffungsvorgang. Bei den CEX-Transaktionsübersichten von Binance, Trade Republic und Revolut ist diese Zuordnung regelmäßig **möglich** und damit vorrangig.
2. **Nur wenn Einzelbetrachtung nicht möglich**: für die **Haltefrist** gilt FIFO je Handelsbezeichnung (zuerst angeschafft = zuerst veräußert), für die **Wertermittlung** die Durchschnittsmethode.
3. **Nur auf dieser zweiten Stufe** erlaubt die Vereinfachung, für die Wertermittlung statt der Durchschnittsmethode ebenfalls FIFO zu unterstellen ([Rz. 61](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

Merke: Die verbreitete Kurzformel "Haltefrist immer FIFO, Wertermittlung Wahlrecht" ist **falsch** - FIFO für die Haltefrist ist die Auffangregel, nicht der Grundsatz.

**Walletbezogene Betrachtung** ([Rz. 62](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)): Es gibt **keine** depot-/börsenübergreifende Gesamt-FIFO-Kette. Jede Wallet bzw. jedes Börsenkonto (Binance, Trade Republic, Revolut) ist getrennt zu betrachten. Innerhalb einer Wallet ist die gewählte Methode je Handelsbezeichnung bis zur vollständigen Veräußerung beizubehalten; nach vollständiger Veräußerung und Neuerwerb darf die Methode gewechselt werden. Je Wallet und je Coin ein eigenes Methodenwahlrecht. Überträge zwischen Wallets sind gesondert zu dokumentieren ([Rz. 103](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

### 2.5 Freigrenze je VZ

| VZ   | Freigrenze § 23 Abs. 3 S. 5 EStG | Rechtsgrundlage                                                                                                                                                                                                                                                                                               |
| ---- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2022 | 600,00 EUR                       | § 23 Abs. 3 S. 5 EStG a.F.; [BMF 10.05.2022 Rz. 53](https://www.bundesfinanzministerium.de/Content/DE/Pressemitteilungen/Finanzpolitik/2022/05/2022-05-09-einzelfragen-zur-ertragsteuerrechtlichen-behandlung-von-virtuellen-waehrungen-und-von-sonstigen-token-bmf-schreiben.pdf?__blob=publicationFile&v=1) |
| 2023 | 600,00 EUR                       | wie 2022; bestätigt [BMF 06.03.2025 Rz. 53](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2) ("bis VZ 2023: 600 EUR")                                                  |
| 2024 | 1.000,00 EUR                     | [Art. 2 Nr. 5 i.V.m. Art. 35 Abs. 4 WaChaG v. 27.03.2024, BGBl. 2024 I Nr. 108](https://www.recht.bund.de/bgbl/1/2024/108/regelungstext.pdf?__blob=publicationFile&v=1)                                                                                                                                       |
| 2025 | 1.000,00 EUR                     | [§ 23 Abs. 3 S. 5 EStG](https://www.gesetze-im-internet.de/estg/__23.html)                                                                                                                                                                                                                                    |
| 2026 | 1.000,00 EUR                     | [§ 23 Abs. 3 S. 5 EStG](https://www.gesetze-im-internet.de/estg/__23.html)                                                                                                                                                                                                                                    |

Es ist eine **FREIGRENZE, kein Freibetrag**: Bei einem Gesamtgewinn von 999,99 EUR bleibt alles steuerfrei; bei 1.000,00 EUR (bzw. 600,00 EUR bis 2023) ist der **volle** Gewinn ab dem ersten Euro steuerpflichtig ([§ 23 Abs. 3 S. 5 EStG](https://www.gesetze-im-internet.de/estg/__23.html); [Rz. 53](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Der amtliche Änderungswortlaut: "In § 23 Absatz 3 Satz 5 wird die Angabe '600 Euro' durch die Angabe '1 000 Euro' ersetzt" (Art. 2 Nr. 5 WaChaG), in Kraft "mit Wirkung vom 1. Januar 2024" (Art. 35 Abs. 4 WaChaG) - erstmals VZ 2024. § 52 EStG enthält keine abweichende Sonderregelung ([§ 52 EStG](https://www.gesetze-im-internet.de/estg/__52.html)).

Die Freigrenze erfasst den Gesamtgewinn aus **sämtlichen** PVG des Kalenderjahres (Krypto + Gold/Edelmetalle + sonstige andere Wirtschaftsgüter + Grundstücke), nicht nur Krypto ([Rz. 53](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). **Nicht** dazu zählen Aktien-/Fonds-/Anleiheverkäufe bei Trade Republic - das ist § 20 EStG (Abgeltungsteuer), nicht § 23. Als Lediger gibt es die Freigrenze nur einmal.

### 2.6 Verlustverrechnung

§ 23 Abs. 3 S. 7 und S. 8 EStG ([§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html)):

- Verluste aus PVG nur mit **Gewinnen aus PVG desselben Kalenderjahres** ausgleichbar; kein Ausgleich mit Arbeitslohn, § 20-Kapitalerträgen oder anderen Einkunftsarten (S. 7).
- Verbleibende Verluste: Rücktrag in den unmittelbar vorangegangenen VZ und Vortrag in Folgejahre, aber **nur** gegen PVG-Gewinne, nach Maßgabe des § 10d EStG (S. 8).
- Krypto-Verluste sind mit allen § 23-Gewinnen verrechenbar (auch Gold, Immobilien), nicht mit § 20 EStG.
- Verlustfeststellung nach § 10d Abs. 4 EStG erforderlich: PVG-Verluste **immer erklären**, auch wenn im Verlustjahr keine Gewinne vorliegen, sonst geht der Verlustvortrag verloren.

---

## 3. § 22 Nr. 3 EStG: Staking, Lending, Earn-Rewards

### 3.1 Tatbestand und Freigrenze

§ 22 Nr. 3 S. 1 EStG: Einkünfte aus Leistungen, die keiner anderen Einkunftsart und nicht § 22 Nr. 1, 1a, 2, 4 zuzuordnen sind. S. 2: "nicht einkommensteuerpflichtig, wenn sie weniger als 256 Euro im Kalenderjahr betragen haben" ([§ 22 EStG](https://www.gesetze-im-internet.de/estg/__22.html)). Ebenfalls **Freigrenze**: bei 256,00 EUR und mehr ist der volle Betrag steuerpflichtig. Betrag unverändert für VZ 2022-2026.

Die 256-EUR-Freigrenze gilt **quellenübergreifend** für alle § 22 Nr. 3-Leistungen zusammen (Staking + Lending + Earn + leistungsbedingte Airdrops + sonstige Leistungen werden addiert), nicht je Quelle ([Rz. 45](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2): "zusammen mit anderen Einkünften aus Leistungen").

| Vorgang                                                                                  | Einordnung                                   | Fundstelle                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passives Staking (Pool/Plattform, z.B. Binance Simple Earn, TR-Staking, Revolut Staking) | § 22 Nr. 3; Ansatz Marktkurs bei Anschaffung | [Rz. 48](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)    |
| Lending (Nutzungsüberlassung auf Zeit)                                                   | § 22 Nr. 3; Ansatz Marktkurs bei **Zufluss** | [Rz. 65](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)    |
| Leistungsbedingter Airdrop (Gegenleistung/Datenpreisgabe)                                | § 22 Nr. 3; sonst nicht steuerbar/Schenkung  | [Rz. 70-75](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2) |
| Aktives Forging/Blockerstellung bei Nachhaltigkeit                                       | ggf. § 15 (Gewerbe) statt § 22 Nr. 3         | [Rz. 33-47](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2) |

### 3.2 Zufluss und Bewertung

Zuflussprinzip nach § 11 Abs. 1 S. 1 EStG: Einnahmen sind im Kalenderjahr des Zuflusses bezogen ([§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html)). Bewertung der Rewards mit dem **Marktkurs im Zufluss-/Anschaffungszeitpunkt**; spätere Kursverluste der Rewards mindern die § 22 Nr. 3-Einkünfte **nicht** - sie wirken sich erst bei der Veräußerung über § 23 EStG aus.

Zuflusszeitpunkt/Claiming ([Rz. 48a](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2), neu 2025): Aus Vereinfachungsgründen darf unterjährig der Zeitpunkt der Einbuchung in die Wallet (Claiming) angenommen werden. Noch nicht geclaimte, aber zugeteilte Rewards sind **spätestens zum Ende des Kalenderjahres** zu erfassen. Für VZ 2022/2023 gilt: Rz. 48a existierte im Schreiben 2022 noch nicht; wegen der Nichtbeanstandung abweichender Aufzeichnungen bis einschließlich VZ 2024 ([Rz. 106](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)) kann für 2022/2023 zulässig argumentiert werden, dass nicht geclaimte Rewards noch nicht zum 31.12. zu erfassen waren.

Marktkurs = Kurs einer Handelsplattform (z.B. Kraken, Coinbase, Bitpanda) oder webbasierten Liste (coinmarketcap.com, coingecko.com); statt sekundengenauer Kurse sind dokumentierte **Tageskurse** (Tagesdurchschnitts-/Tageszeit-/Tagesschlusskurs) zulässig, solange die Wertermittlung **gleichmäßig** erfolgt ([Rz. 43, 91](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Praxisregel: eine Kursquelle und eine Tageskurs-Definition wählen, dokumentieren und für Anschaffung UND Veräußerung durchgängig beibehalten.

### 3.3 Folgewirkung auf die Anschaffungskosten (Verzahnung § 22 Nr. 3 / § 23)

Zweistufig, **keine Doppelbesteuerung**, aber zwei getrennte Erfassungen mit **zwei getrennten Freigrenzen** (256 EUR und 1.000/600 EUR):

1. **Zufluss** der Reward-Coins → § 22 Nr. 3, Ansatz Marktkurs (Freigrenze 256 EUR).
2. Derselbe Wert bildet zugleich die **Anschaffungskosten** der Reward-Coins ([Rz. 54, 65](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Die **spätere Veräußerung** innerhalb eines Jahres unterliegt § 23 (Freigrenze 1.000/600 EUR). Die Haltefrist der Rewards beginnt mit dem **Zufluss** neu, nicht mit der Anschaffung der eingesetzten Coins.

Hard Fork ([Rz. 67, 68](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)): keine § 22 Nr. 3-Einkünfte bei der Fork selbst. Anschaffungszeitpunkt der neuen Coins = der der ursprünglichen; Anschaffungskosten werden im Verhältnis der Marktkurse im Fork-Zeitpunkt aufgeteilt (ist den neuen Coins kein Wert beizumessen, verbleiben die Kosten bei den alten). Günstig: Eine Fork auf lange gehaltene Coins ist sofort außerhalb der Jahresfrist. Airdrop mit Ansatz 0,00 EUR bei Zufluss (kein Marktkurs ermittelbar, [Rz. 73](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)): späterer Veräußerungsgewinn = voller Erlös.

### 3.4 Verlustverrechnung § 22 Nr. 3

§ 22 Nr. 3 S. 3 und S. 4 EStG ([§ 22 EStG](https://www.gesetze-im-internet.de/estg/__22.html)): Verluste (Werbungskostenüberschuss) nicht mit anderen Einkunftsarten ausgleichbar, kein Abzug nach § 10d im laufenden VZ; aber Rück-/Vortrag **nur gegen gleichartige § 22 Nr. 3-Leistungen** (§ 10d Abs. 4 gilt entsprechend). **Getrennter Verlusttopf**: § 22 Nr. 3-Verluste sind nicht mit § 23-Gewinnen verrechenbar und umgekehrt.

---

## 4. Maßgebliche BMF-Schreiben und BFH-Rechtsprechung

| Quelle | Datum / Az                                                             | Fundstelle / Kernaussage                                                                                                                                                                                    | Link                                                                                                                                                                                                                                                            |
| ------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BMF    | 10.05.2022, IV C 1 - S 2256/19/10003 :001, DOK 2022/0493899            | BStBl I 2022 S. 668. Erstes umfassendes Krypto-Schreiben; ersetzt durch Fassung 2025                                                                                                                        | [PDF](https://www.bundesfinanzministerium.de/Content/DE/Pressemitteilungen/Finanzpolitik/2022/05/2022-05-09-einzelfragen-zur-ertragsteuerrechtlichen-behandlung-von-virtuellen-waehrungen-und-von-sonstigen-token-bmf-schreiben.pdf?__blob=publicationFile&v=1) |
| BMF    | 06.03.2025, IV C 1 - S 2256/00042/064/043, DOK COO.7005.100.4.11527963 | **BStBl I 2025 S. 658** (bestätigt 23.07.2026). Neufassung; 106 Rz.; neu: Kap. III Mitwirkungs-/Aufzeichnungspflichten (Rz. 87-105). Anzuwenden auf alle offenen Fälle (Rz. 106); ersetzt BMF v. 10.05.2022 | [PDF](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)                                                                   |
| BFH    | 14.02.2023, IX R 3/22                                                  | BStBl II 2023 S. 571; BFHE 280, 24. Currency Token = andere Wirtschaftsgüter; **kein normatives Vollzugsdefizit** 2017 (BTC/ETH/XMR). Vorinstanz FG Köln 25.11.2021, 14 K 1178/20                           | [BFH-Datenbank (/en/-Pfad)](https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/STRE202310057/)                                                                                                                              |

BFH IX R 3/22 zur Argumentation: Verfassungswidrig ist nur ein Widerspruch zwischen materieller Steuernorm und einer nicht auf Durchsetzung angelegten Erhebungsregel; bloße tatsächliche Vollzugsschwierigkeiten genügen nicht. Das Argument "das Finanzamt kann es ohnehin nicht prüfen" ist damit höchstrichterlich erledigt.

Hinweis Zitierweise BFH-Datenbank: nur der `/en/`-Pfad ist erreichbar (der `/de/`-Pfad liefert HTTP 404). URL-Muster: `https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/<STRE-Nummer>/`.

Anhängiges Verfahren: ⚠️ nicht verifiziert - FG Nürnberg, Urteil v. 22.01.2025, 3 K 760/22 (Krypto-Gewinne als sonstige Einkünfte, Revision zugelassen). Vor Abgabe/Einspruch prüfen, ob ein BFH-Az vergeben wurde, um ein Einspruchsverfahren nach § 363 Abs. 2 AO ruhend stellen zu können.

Utility/Security Token ([Rz. 79-86](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)): Einlösung Utility Token unbeachtlich (Rz. 79, 80; BFH v. 06.02.2018, IX R 33/17, BStBl II S. 525). Security Token = Rz. 81-86: Weichenstellung Schuldverschreibung Rz. 83; Sachleistungsanspruch → § 23 (Rz. 84, 85); Kapitalforderung → laufende Erträge § 20 Abs. 1 Nr. 7, Veräußerung § 20 Abs. 2 S. 1 Nr. 7 EStG, **keine** Jahresfrist (Rz. 86).

---

## 5. Dokumentations- und Mitwirkungspflichten; ausländische Börsen; DAC8/KStTG

### 5.1 Allgemeine Pflichten

- § 150 Abs. 2 AO: Angaben in der Steuererklärung wahrheitsgemäß nach bestem Wissen und Gewissen ([Rz. 88](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2); [§ 150 AO](https://www.gesetze-im-internet.de/ao_1977/__150.html)). Unvollständige Krypto-Erklärung kann strafrechtlich relevant werden.
- § 153 AO: Anzeige- und Berichtigungspflicht bei nachträglich erkannter Unrichtigkeit ([§ 153 AO](https://www.gesetze-im-internet.de/ao_1977/__153.html)) - einschlägig, falls in der bereits erledigten Erklärung 2021 Krypto-Vorgänge nicht erfasst wurden.
- § 90 Abs. 1 AO: vollständige und wahrheitsgemäße Offenlegung ([§ 90 AO](https://www.gesetze-im-internet.de/ao_1977/__90.html)).
- Erweiterte 6-jährige Aufbewahrung nach § 147a AO nur bei Überschusseinkünften > 500.000 EUR/Jahr (ab 01.01.2027: 750.000 EUR) - für diesen Fall (Bruttolohn ca. 20 TEUR) **nicht** einschlägig ([Rz. 105](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

### 5.2 Erhöhte Mitwirkung bei ausländischen Börsen (Binance, Revolut)

§ 90 Abs. 2 AO: bei Auslandssachverhalten Sachverhaltsaufklärung, Beweismittelbeschaffung, Ausschöpfung aller rechtlichen und tatsächlichen Möglichkeiten ([§ 90 AO](https://www.gesetze-im-internet.de/ao_1977/__90.html)). Bei Handel über ausländische CEX begründet dies eine **erweiterte** Mitwirkungspflicht ([Rz. 89](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)): "insbesondere den regelmäßigen und vollständigen Abruf der Transaktionsübersichten". Kernsatz: "Fehlende Aufzeichnungen und Datenverluste (z.B. wegen Insolvenz der Handelsplattform oder aufgrund eines Hacker-Angriffs) gehen zu Lasten der Steuerpflichtigen."

Direkt relevant für **Binance** (ausländischer Betreiber) und **Revolut**: Transaktionshistorien frühzeitig und vollständig herunterladen und dauerhaft sichern. Der Abrufzeitraum ist bei vielen Anbietern begrenzt ([Rz. 29a](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2): "Bei einigen Anbietern ist die Möglichkeit des Abrufs ... zeitlich beschränkt"). Für die offenen VZ 2022 und 2023 akut: **vor** Erstellung der Erklärung 2022 (Frist 31.12.2026) sichern.

### 5.3 Steuerreports und Nachweiskatalog

Ein Steuerreport ist zugrunde zu legen, wenn er "plausibel erscheint": keine offenkundigen Lücken (fehlende Anschaffungskosten, Wallets, Plattformen), in sich schlüssig, kein Widerspruch zu sonstigen Erkenntnissen ([Rz. 90](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Regelmäßig zusätzlich erforderlich: Auszüge der **Reporteinstellungen** (angesetzte Kurse, genutztes Verbrauchsfolgeverfahren wie FIFO). **Mehrere Reports** (z.B. je Plattform) sind ausdrücklich zulässig; jeder Report ist bei der Gleichmäßigkeit der Wertermittlung **gesondert** zu beurteilen ([Rz. 91](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)) - eine einheitliche Kursquelle über alle Anbieter hinweg ist **nicht** zwingend. Unplausibel wird es erst, wenn die Reports zusammengenommen nicht alle Wallets/Plattformen abdecken oder Überträge zwischen Plattformen ohne Anschaffungsdaten "ins Leere" laufen.

Nachweiskatalog Privatvermögen ([Rz. 101-103](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)): Die Finanzbehörde kann Transaktionsübersichten, CSV-Dateien und Screenshots anfordern (Rz. 101; Begründung der Screenshot-Anforderung: CSV/XML sind technisch manipulierbar, [Rz. 29a](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). Jedes PVG muss **einzeln** nachvollziehbar sein (Rz. 102): Klarname/Kürzel, Zahl der Coins, Gewinn mit Anschaffungskosten und Veräußerungserlös bzw. Zeitpunkt und Kurs von An- und Verkauf, Haltedauer. Bei Lending zusätzlich Überlassungsbeginn/-ende/-gegenstand/-entgelt/-konditionen. Rz. 103: Dokumentation der gewählten Verwendungsreihenfolge je Wallet sowie der Umschichtungen zwischen Wallets. Für Kreditkartenzahlungen aus Krypto-Guthaben (Revolut) ist regelmäßig die Kreditkartenabrechnung als Nachweis ausreichend ([Rz. 103](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)).

Zeitliche Erleichterung: Für VZ **bis einschließlich 2024** werden abweichende Aufzeichnungen (außerhalb GoBD) und die alten Kursvorgaben (2022) nicht beanstandet ([Rz. 106](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2)). **Ab VZ 2025** gilt die volle Dokumentationstiefe nach Rz. 87 ff.

### 5.4 DAC8 / KStTG – Meldepflichten

Das [Kryptowerte-Steuertransparenz-Gesetz (KStTG)](https://www.gesetze-im-internet.de/ksttg/BJNR1600B0025.html) v. 22.12.2025 (BGBl. 2025 I Nr. 352, in Kraft ab 24.12.2025) setzt DAC8 (Richtlinie (EU) 2023/2226) und das OECD-CARF um. Das EStG selbst wird dadurch nicht geändert - die materielle Besteuerung nach §§ 22, 23 EStG bleibt unverändert.

- Erster Meldezeitraum: **Kalenderjahr 2026** ([§ 21 KStTG](https://www.gesetze-im-internet.de/ksttg/__21.html): "erstmals für das Kalenderjahr 2026 zu erfüllen"; [§ 10 KStTG](https://www.gesetze-im-internet.de/ksttg/__10.html): Meldezeitraum = Kalenderjahr).
- Anbieter melden jährlich **spätestens zum 31. Juli** für den vorangegangenen Meldezeitraum an das Bundeszentralamt für Steuern ([§ 9 KStTG](https://www.gesetze-im-internet.de/ksttg/__9.html)) - erste Meldung damit spätestens **31.07.2027**.

Konsequenz für den Fall: Aus dem KStTG selbst folgen für **VZ 2022-2025 keine** automatischen Krypto-Kontrollmitteilungen. Ab VZ 2026 werden Binance/Trade Republic/Revolut-Daten (soweit die Anbieter erfasst sind) an das BZSt gemeldet und automatisch ausgetauscht; die Erklärungen ab VZ 2026 sollten mit den Anbieterdaten übereinstimmen. **Wichtig, nicht falsch beruhigen**: Unabhängig vom KStTG bleiben Sammelauskunftsersuchen nach § 93 Abs. 1a AO und Erkenntnisse aus dem zwischenstaatlichen Auskunftsverkehr auch für Altjahre möglich; solche Ersuchen sind in der Vergangenheit tatsächlich ergangen. Ab VZ 2026 gemeldete Daten können Anlass für Rückfragen zu Altjahren geben.

---

## 6. Arbeitsanleitung: Berechnung über Binance, Trade Republic, Revolut

### 6.1 Benötigte Exporte je Quelle

| Quelle         | Zu beschaffen                                                                                                                                                                  | Besonderheit                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Binance        | Vollständige Transaktionshistorie (Trades, Convert, Earn/Simple-Earn-Rewards, Ein-/Auszahlungen, interne Transfers) als CSV; Steuerreport falls verfügbar; Reporteinstellungen | Ausländischer Betreiber → § 90 Abs. 2 AO; Abrufzeitraum begrenzt, **frühzeitig** sichern (Rz. 29a)                                                                                                                       |
| Trade Republic | Jährlicher Krypto-Transaktionsreport (nach Jahresende bereitgestellt)                                                                                                          | Echte Kryptowerte, § 23 EStG; **kein** Steuerabzug, taucht **nicht** in der Jahressteuerbescheinigung auf; separat in Anlage SO ([TR-Support](https://support.traderepublic.com/de-de/432-Wie-werden-Crypto-versteuert)) |
| Revolut        | Vollständiger Krypto-Export inkl. Käufe/Verkäufe/Tausch, Staking-Rewards **und Kartenzahlungen aus Krypto**; Kreditkartenabrechnung                                            | Jede Kartenzahlung = eigenes PVG (Rz. 60); Verwahrmodell prüfen (§ 23 vs. § 20, offen)                                                                                                                                   |

Kursquelle und Tageskurs-Definition einmal festlegen, dokumentieren, für Anschaffung und Veräußerung gleichmäßig anwenden (Rz. 43, 91).

### 6.2 Einlieferungen von Börse zu Börse – Anschaffungshistorie wandert mit

Ein Transfer eigener Coins von Börse A auf Börse B ist **keine** Veräußerung, sondern eine Umbuchung. Anschaffungszeitpunkt und Anschaffungskosten der ursprünglichen Anschaffung **wandern mit** - Börse B kennt diese Daten nicht und setzt im Report oft fälschlich den Einlieferungszeitpunkt als "Anschaffung" oder einen Wert von 0 an. Deshalb:

- Bei jedem Zu-/Abgang die Gegenseite identifizieren (Abgang auf A = Zugang auf B); Transfer als solchen markieren, nicht als Trade.
- Ursprüngliche Anschaffungsdaten (Datum, Kosten) aus dem Quell-Report auf den Ziel-Report übertragen; die walletbezogene Methode je Coin fortführen (Rz. 62).
- Überträge dokumentieren (Rz. 103); bei Bedarf Wallet-Adressen/Transaktions-Hashes vorhalten (Rz. 104).

### 6.3 Typische Fehlerquellen

- Coin-zu-Coin-Tausch nicht als Veräußerung erfasst (Rz. 54, 55).
- Kartenzahlung/Bezahlen mit Krypto (Revolut) nicht als PVG erfasst (Rz. 60).
- Transfer zwischen eigenen Börsen fälschlich als Kauf/Verkauf oder mit Anschaffungskosten 0 gebucht.
- Depotübergreifende Gesamt-FIFO-Kette gebildet statt walletbezogener Betrachtung (Rz. 62).
- Kurzformel "Haltefrist immer FIFO" statt Einzelbetrachtung als Grundsatz (Rz. 61).
- Report deckt nicht alle Plattformen ab → Plausibilität fehlt (Rz. 90).
- Report-Angabe "365 Tage" statt taggenauer Jahresfrist nach §§ 187, 188 BGB (Grenzfälle, Schaltjahr).
- Staking-Rewards zum 31.12. vergessen (ab VZ 2025 auch nicht geclaimte, Rz. 48a).
- § 22 Nr. 3 (256 EUR) und § 23 (1.000/600 EUR) vermischt - zwei getrennte Freigrenzen und Verlusttöpfe.
- Werbungskosten nicht auf steuerbare/nicht steuerbare PVG aufgeteilt (Rz. 59).
- Trade-Republic-Krypto in der Jahressteuerbescheinigung gesucht - dort **nicht** enthalten.

### 6.4 ELSTER – Anlage SO (Verortung ⚠️ Zeilen nach amtlicher Anleitung 2024, vor Nutzung an aktueller ELSTER-Maske abgleichen)

- **Sonstige Leistungen (§ 22 Nr. 3)** - Staking, Lending, leistungsbedingte Airdrops: Zeilen 10-17 der Anlage SO.
- **Private Veräußerungsgeschäfte (§ 23)** - Krypto-Verkäufe/Tausch innerhalb Jahresfrist: Zeilen 41-47 sowie 54, 55.
- Gewinne **unterhalb** der Freigrenze sind in der Anlage SO **nicht** einzutragen (amtliche Anleitung). Verluste dagegen erklären (Verlustfeststellung).

---

## 7. Pflichtveranlagungs-Trigger und Fristen

Dies ist verfahrensrechtlich der wichtigste Punkt und wird häufig übersehen. Krypto-Einkünfte (§ 23, § 22 Nr. 3) unterliegen **keinem** Lohnsteuerabzug. Nach § 46 Abs. 2 Nr. 1 EStG wird aus der Antrags- eine **Pflichtveranlagung**, wenn "die positive Summe der einkommensteuerpflichtigen Einkünfte, die nicht dem Steuerabzug vom Arbeitslohn zu unterwerfen waren, ... mehr als 410 Euro beträgt" ([§ 46 EStG](https://www.gesetze-im-internet.de/estg/__46.html)).

| Schwelle                                                                                                    | Wirkung                                                            |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Krypto-PVG-Gewinn ≥ Freigrenze (600 EUR bis 2023 / 1.000 EUR ab 2024) **oder** § 22 Nr. 3-Rewards ≥ 256 EUR | Einkünfte werden voll steuerpflichtig                              |
| Summe der nicht lohnsteuerpflichtigen Einkünfte > 410 EUR                                                   | **Pflichtveranlagung** nach § 46 Abs. 2 Nr. 1 EStG → Abgabepflicht |
| Summe ≤ 410 EUR                                                                                             | Härteausgleich nach § 46 Abs. 3 EStG: voller Abzug vom Einkommen   |
| Summe > 410 EUR bis 820 EUR                                                                                 | gleitender Härteausgleich nach § 70 EStDV                          |

**Härteausgleich** (bei diesem Einkommensprofil oft entscheidend): § 46 Abs. 3 EStG zieht Einkünfte ohne Lohnsteuerabzug bis 410 EUR wieder vom Einkommen ab; § 70 EStDV ergänzt einen gleitenden Abzug bis 820 EUR ([§ 46 EStG](https://www.gesetze-im-internet.de/estg/__46.html); [§ 70 EStDV](https://www.gesetze-im-internet.de/estdv_1955/__70.html)). Wirkung: Staking-Rewards von z.B. 300 EUR reißen zwar die 256-EUR-Freigrenze und sind voll steuerpflichtig, werden aber - sofern keine weiteren Nebeneinkünfte - über § 46 Abs. 3 EStG voll wieder abgezogen; effektive Steuerlast null. Ab VZ 2024 läuft der Härteausgleich bei reinen § 23-Gewinnen wegen der 1.000-EUR-Freigrenze meist leer (bis 1.000 EUR ohnehin steuerfrei, darüber schnell > 820 EUR), bei § 22 Nr. 3-Einkünften dagegen weiterhin voll wirksam.

**Fristfolge Pflichtveranlagung**: Anlaufhemmung bis zu drei Jahren nach § 170 Abs. 2 S. 1 Nr. 1 AO ([§ 170 AO](https://www.gesetze-im-internet.de/ao_1977/__170.html)); die vierjährige Festsetzungsfrist beginnt erst mit Ablauf des dritten Jahres nach dem VZ (faktisch bis zu 7 Jahre). Dagegen Antragsveranlagung (keine Krypto-Überschreitung): 4 Jahre nach § 169 AO ohne Anlaufhemmung. Für die konkrete Abgabefrist siehe die Fristentabelle im Skill-Hauptteil; harte Frist im Fall ist VZ 2022.

**Kirchensteuer im Austrittsjahr 2025**: ⚠️ Ländernorm, Kernaussage plausibel, Zwölftelung vor Nutzung an [§ 5 KiStG NRW](https://recht.nrw.de/lmi/owa/br_bes_text?anw_nr=2&bes_id=3550&aufgehoben=N&keyword=Land+Nordrhein-Westfalen) prüfen. Krypto-Einkünfte gehen in die KiSt-Bemessungsgrundlage (NRW 9%) ein. Die KiSt-Pflicht endet mit Ablauf des Austrittsmonats; bei nicht ganzjähriger Pflicht wird je Mitgliedschaftsmonat ein Zwölftel erhoben. Folge: Auch ein **nach** dem Austritt realisierter Krypto-Gewinn erhöht über die Zwölftelung noch die KiSt 2025. Timing von Verkäufen im Austrittsjahr ist nicht neutral.

---

## 8. Checkliste je Steuerjahr

Für jeden offenen VZ (2022, 2023, 2024, 2025; Ausblick 2026) durchgehen:

- [ ] Vollständige Transaktionsexporte Binance + Trade Republic + Revolut beschafft und **dauerhaft gesichert** (Binance zuerst, Abrufzeitraum begrenzt).
- [ ] Kursquelle und Tageskurs-Definition festgelegt und dokumentiert (Rz. 43, 91).
- [ ] Alle Käufe, Verkäufe, **Tausche**, Kartenzahlungen erfasst; jeder Tausch als Veräußerung + Anschaffung.
- [ ] Börsenübergreifende Transfers als Umbuchung markiert; Anschaffungshistorie mitgeführt.
- [ ] Verwendungsreihenfolge je Wallet/Coin bestimmt (Einzelbetrachtung vorrangig; sonst FIFO/Durchschnitt), dokumentiert und beibehalten.
- [ ] Jahresfrist je Veräußerung taggenau nach §§ 187, 188 BGB geprüft (nicht "365 Tage").
- [ ] § 23-Gesamtgewinn aller PVG ermittelt; Freigrenze angesetzt: **600 EUR (2022/2023)** bzw. **1.000 EUR (ab 2024)**.
- [ ] Staking/Lending/Earn-Rewards nach § 22 Nr. 3 erfasst; Bewertung im Zufluss; Freigrenze **256 EUR** quellenübergreifend; ab VZ 2025 auch nicht geclaimte Rewards zum 31.12.
- [ ] Reward-Zuflusswert als Anschaffungskosten für die spätere § 23-Veräußerung übernommen (Haltefrist ab Zufluss neu).
- [ ] Werbungskosten (Gebühren) auf steuerbare/nicht steuerbare PVG aufgeteilt.
- [ ] Verluste getrennt geführt (§ 23-Topf vs. § 22 Nr. 3-Topf); Verlustfeststellung nach § 10d Abs. 4 EStG beantragt, auch ohne Gewinne.
- [ ] **Pflichtveranlagung** geprüft: nicht-lohnsteuerpflichtige Einkünfte > 410 EUR? (§ 46 Abs. 2 Nr. 1 EStG) → Abgabepflicht + Anlaufhemmung § 170 AO.
- [ ] Härteausgleich § 46 Abs. 3 EStG / § 70 EStDV geprüft (Grenzen 410/820 EUR).
- [ ] Anlage SO befüllt: § 22 Nr. 3 (Zeilen 10-17), § 23 (Zeilen 41-47, 54, 55); Beträge unter Freigrenze nicht eintragen.
- [ ] Steuerreport-Plausibilität geprüft: alle Plattformen abgedeckt, Reporteinstellungen (Kursquelle, Verbrauchsfolge) beigefügt/vorgehalten (Rz. 90).
- [ ] 2025: Kirchenaustritt und Zwölftelung der KiSt bei Verkäufen im Jahr beachtet.
- [ ] 2026: Abgleich mit KStTG-Anbietermeldungen vorbereiten (erste BZSt-Meldung bis 31.07.2027).

---

## Offene Punkte / noch zu prüfen

- **Neueres BMF-Schreiben?** Ob nach dem 06.03.2025 bis Juli 2026 ein Ergänzungs-/Nachfolgeschreiben zu Kryptowerten ergangen ist, konnte wegen Bot-Schutz der BMF-Seiten nicht abschließend verifiziert werden; über Websuche kein neueres Schreiben auffindbar. Das Schreiben soll "sukzessive" ergänzt werden (NFT, Liquidity Mining fehlen). Vor Erstellung der Erklärungen erneut prüfen.
- **BStBl-Fundstelle 2025**: BStBl I 2025 S. 658 nur aus Sekundärquellen; ⚠️ nicht amtlich verifiziert. Datum, GZ, DOK aus dem Original-PDF gesichert.
- **Zehnjahresfrist bei Utility/Security Token**: Rz. 63 schließt die Verlängerung nur für Currency/Payment Token aus; für andere Tokenarten fehlt eine Aussage. Höchstrichterlich ungeklärt.
- **Trade Republic**: nach TR-Support echte Kryptowerte, § 23 EStG (Verwahrmodell im Einzelfall dennoch prüfen, falls einzelne Produkte als ETP/Schuldverschreibung ausgestaltet sind → ggf. § 20 EStG, Rz. 83-86).
- **Revolut**: Verwahrmodell ungeprüft - echte Kryptowerte (§ 23) oder synthetisches/derivatives Produkt (§ 20)? Vor Erklärung klären.
- **NFT und DeFi** (Liquidity Mining/Pools, Wrapping, Bridging): im BMF-Schreiben nicht geregelt, hier nicht vertieft.
- **Anhängige Verfahren** zu § 22 Nr. 3-Staking/Lending: FG Nürnberg 3 K 760/22 (Revision zugelassen) ⚠️ nicht verifiziert; BFH-Az und Ruhensmöglichkeit (§ 363 Abs. 2 AO) vor Einspruch prüfen.
- **KStTG-Änderungen der AO** (Art. 4 des Artikelgesetzes): mögliche zusätzliche Verschärfung von Mitwirkungs-/Aufbewahrungspflichten ab 2026 nicht im Detail geprüft.
- **§ 5 KiStG NRW**: Zwölftelung im Austrittsjahr an der Ländernorm gegenprüfen.
- **ELSTER-Zeilennummern** der Anlage SO: nach amtlicher Anleitung 2024; jahres- und maskenabhängig, vor Eintragung abgleichen.
