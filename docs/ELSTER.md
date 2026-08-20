# ELSTER — Schnittstellen und ERiC

Was von den Entwicklerbereich-Downloads wir brauchen, was nicht, und was beim
Anbinden von ERiC herausgekommen ist.

Der Ordner `docs/Elster/` ist per `docs/.gitignore` **komplett aus Git
ausgeschlossen**: die Pakete stammen aus dem passwortgeschützten
Entwicklerbereich, die ERiC-Jars sind je 0,5–0,8 GB, und die Lizenz erlaubt
keine Weitergabe. Neu aufsetzen: im Entwicklerbereich herunterladen und nach
`docs/Elster/` legen.

## Scope

Einkommensteuererklärung für **Privatpersonen und Kleingewerbe**,
Veranlagungszeiträume **2021–2026**. Alles, was nur Arbeitgeber, Banken,
Kapitalgesellschaften oder die Grundsteuer betrifft, ist nicht Scope.

## Schnittstellen-Landkarte

| Schnittstelle                                           | Typ           | Für uns                                                                  |
| ------------------------------------------------------- | ------------- | ------------------------------------------------------------------------ |
| **ERiC 44.2.4.0**                                       | native C-Lib  | **Kern** — validieren, signieren, übermitteln                            |
| **v11** (Auth, TransferHeader, ELSTER-Token)            | XML           | **Pflicht** — Auth-Layer unter fast allem                                |
| **ElsterObjektspeicher (OTTER) v1.4.6**                 | REST, OpenAPI | Objekt-Up-/Download, mTLS + Custom-Header                                |
| **RABE-Belegdatenhaltung v2.3**                         | REST, OpenAPI | Belege an Formularfelder hängen (`referenzId`)                           |
| **ElsterDatenabholung v32**                             | XML (TH11)    | Bescheide und Postfachnachrichten abholen                                |
| **ElsterKontoabfrage 2.1.3**                            | XML           | nice-to-have — Steuerkonto, Vorauszahlungen                              |
| **VaSt** (`Dokumentationen/VaSt-Informationen_v1.pptx`) | Konzept       | **hoch relevant** — vorausgefüllte Steuererklärung, Belegabruf über ERiC |

Nur OTTER und RABE sind echtes REST. Alles andere läuft über ERiC oder das
TH11-XML-Protokoll.

## Was archiviert wurde

Unter `docs/Elster/_archiv/` liegt, was außerhalb des Scopes liegt —
verschoben statt gelöscht, weil ein erneuter Download einen Portal-Login
braucht. Wenn du sicher bist:

```bash
rm -rf "docs/Elster/_archiv"
```

| Archiviert                              | Größe  | Warum                                                       |
| --------------------------------------- | ------ | ----------------------------------------------------------- |
| `ERiC-44.2.4.0-Windows-x86_64.jar`      | 513 MB | lokal macOS, Docker/CI Linux, Devcontainer deckt Windows ab |
| Vordrucke VZ 2015–2020                  | 682 MB | vor unserem Veranlagungszeitraum                            |
| FEIN, KSt, KSt_Zerlegung                | 250 MB | Personengesellschaften, Kapitalgesellschaften               |
| Grundsteuer (3 Ordner)                  | 15 MB  | eigenes Verfahren, nicht Einkommensteuer                    |
| `VZ_unabhaengig`                        | 19 MB  | Körperschaft-, Fonds-, Grundsteuerverfahren                 |
| ElsterLohn Lohnsteuerbescheinigung 1.36 | 137 MB | Arbeitgeber stellt aus, wir sind Empfänger                  |
| v201 (LAVENDEL/ELStAM)                  | 8,8 MB | Arbeitnehmer an-/abmelden, Payroll                          |
| Anlage_13a, Anlage_34a                  | —      | Land-/Forstwirtschaft, Thesaurierung                        |
| GewSt_Zerlegung                         | —      | Zerlegung auf mehrere Gemeinden                             |
| LStA, StAbS50a, KapEStA, KapEStInvStG   | —      | Anmeldungssteuern für Arbeitgeber und Banken                |
| Bescheidnummern GSt, USt                | —      | ESt-Variante bleibt                                         |

Behalten wurde je Jahr: **ESt, EUER, GewSt, USt** (Erklärungssteuern) und
**UStVA** (Anmeldungssteuern). Ergebnis: 3,0 GB → 1,4 GB, davon 1,3 GB die zwei
ERiC-Jars.

## ERiC — Erkenntnisse aus der Anbindung

Umgesetzt in [`packages/eric`](../packages/eric/README.md).

### Die `.jar` ist kein Java-Artefakt

Sie ist nur das signierte Zip, in dem Elster das Plattform-SDK ausliefert.
Drin liegt `lib/libericapi.dylib` bzw. `.so` — eine reine C-Bibliothek. Das
mitgelieferte Python-Beispiel lädt sie per `ctypes`, wir per `bun:ffi`. Keine
JVM, kein JNI. Java ist nur eine von drei angebotenen Sprachbindungen (C++,
Java/JNA, Python).

### Harte Laufzeit-Beschränkungen

Gemessen mit `bun run --cwd packages/eric behaviour`:

| Beobachtung               | Wert                                    | Konsequenz                    |
| ------------------------- | --------------------------------------- | ----------------------------- |
| `EricInitialisiere`       | 18 ms kalt, 2 ms warm                   | unkritisch                    |
| Validierung ESt_2020      | ~55–70 ms                               | blockiert den Event-Loop      |
| 10 gleichzeitige Promises | 582 ms, strikt seriell                  | kein Nebenlauf im Prozess     |
| Zweite Instanz            | `ERIC_GLOBAL_MEHRFACHE_INITIALISIERUNG` | genau eine Instanz je Prozess |
| RSS nach 50 Validierungen | 106 MB, stabil                          | keine Leaks erkennbar         |

Daraus folgt der Zuschnitt fürs Backend: ERiC läuft **nicht** inline im
Hono-Prozess, sondern als eigener Service mit serialisierter Queue oder einem
Pool aus mehreren Prozessen. Ein einzelner blockierender Aufruf würde sonst
jeden parallelen Request ausbremsen.

### Hersteller-ID

- `74931` aus dem Beispieldatensatz ist **gesperrt** → `ERIC_IO_TESTHERSTELLERID_GESPERRT`
- `99999` funktioniert als Test-ID und validiert vollständig durch
- Produktivbetrieb braucht eine **eigene**, im Entwicklerbereich beantragte ID

Die Hersteller-ID wird geprüft, **bevor** die Plausibilitätsprüfung läuft —
mit gesperrter ID bleibt der Rückgabepuffer leer und man sieht keine
Fachfehler. Nur die Schema-Validierung greift davor.

### Prüfreihenfolge

```
XML-Schema  →  Hersteller-ID  →  Plausibilität (Feldregeln)
```

### Fehler kommen feldgenau zurück

`EricBearbeiteVorgang` liefert bei `ERIC_GLOBAL_PRUEF_FEHLER` ein XML mit
Feldpfad, Vordruckzeile, Fehler-ID und Klartext:

```xml
<FehlerRegelpruefung>
  <Feldidentifikator>/ESt1A[1]/Allg[1]/BV[1]/E0102102[1]</Feldidentifikator>
  <VordruckZeilennummer>31</VordruckZeilennummer>
  <FachlicheFehlerId>ungueltigeIBAN</FachlicheFehlerId>
  <Text>Feld '…': Ungültige IBAN: …</Text>
</FehlerRegelpruefung>
```

Genau die Granularität, die das MCP-Interface braucht, um dem LLM zu sagen,
welches Feld in welcher Anlage klemmt. `packages/eric/src/parse.ts` zieht
daraus `feldkennung` (`E0102102`) und `vordruckZeilennummer`.

Mit `Flag.PRUEFE_HINWEISE` kommen zusätzlich `<Hinweis>`-Blöcke —
plausibilitätskonform, aber fachlich auffällig (z. B. Kirchensteuer in Anlage N
angegeben, aber nicht bei den Sonderausgaben). Für die App die interessanteren
Meldungen.

### Test-IdNr sind absichtlich ungültig

Test-Identifikationsnummern mit führender Null (z. B. `07792563183` aus
`ESt_2020.xml`) haben eine bewusst falsche Prüfziffer, damit sie nicht
produktiv durchrutschen. `EricPruefeIdentifikationsMerkmal` lehnt sie korrekt
ab — sie funktionieren nur im Testmerker-Kontext eines vollständigen
Datensatzes. Nicht als Bug missverstehen.

### macOS: Gatekeeper

Die Dylibs sind nur ad-hoc signiert und tragen nach jedem Entpacken erneut das
Quarantäne-Flag. `dlopen` scheitert dann mit _library load disallowed by system
policy_. `scripts/extract-eric.sh` räumt das auf macOS selbst weg — sonst
tappt man nach jedem Re-Extract wieder hinein:

```bash
xattr -dr com.apple.quarantine vendor/eric
```

Unter Linux (Docker, CI) entfällt das.

### Container

- Basis-Image **Debian-slim**, nicht Alpine — ERiC ist gegen glibc gelinkt
- Ziel-Architektur beachten: Apple Silicon ist arm64, Docker-Deploy meist
  x86_64. Das Linux-Jar liefert nur x86_64.
- Plugins werden beim Start aus `lib/plugins/` geladen; wir extrahieren nur das
  benötigte Subset (siehe `scripts/extract-eric.sh`)

## Testzertifikate

`Dokumentationen/Test_Zertifikate/`, PIN für alle: `123456`. Funktionieren nur
mit gesetztem Testmerker; ohne Testmerker provozieren sie einen serverseitigen
Fehler. Laut beiliegendem Readme nicht weitergeben.

| Datei                   | Inhalt                                |
| ----------------------- | ------------------------------------- |
| `test-soft-pse.pfx`     | persönlich, mit Steuernummer          |
| `test-softidnr-pse.pfx` | persönlich, mit Identifikationsnummer |
| `test-softorg-pse.pfx`  | Organisationszertifikat               |

## Offen

- **Eigene Hersteller-ID** im Entwicklerbereich beantragen
- **ERiC-Dokumentationspaket** fehlt noch (`ERiC-<version>-Dokumentation.zip`)
  mit `ERiC-Entwicklerhandbuch.pdf`, `ERiC-Tutorial.pdf` und
  `Datenartversionmatrix.xml` — letztere brauchen wir, um gültige
  `datenartVersion`-Werte je Jahr aufzulösen
- **Zulassungsverfahren** als Softwarehersteller vor Produktivbetrieb
- **VaSt-Belegabruf** — Voraussetzungen und Ablauf aus der Präsentation
  herausarbeiten
