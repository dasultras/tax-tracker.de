# ELSTER — Schnittstellen und ERiC

Was von den Entwicklerbereich-Downloads wir brauchen, was nicht, und was beim
Anbinden von ERiC herausgekommen ist.

Lege die SDK-Archive unter `docs/Elster/Downloads/` ab. Git ignoriert dort alle Downloads.
Die Lizenz erlaubt keine [isolierte Weitergabe](#lizenz-und-weitergabe).
Das [SDK-Setup](../../packages/eric/README.md#setup) beschreibt Download und Extraktion.

## Scope

Einkommensteuererklärung für **Privatpersonen und Kleingewerbe**,
Veranlagungszeiträume **2021–2026**. Alles, was nur Arbeitgeber, Banken,
Kapitalgesellschaften oder die Grundsteuer betrifft, ist nicht Scope.

## Schnittstellen-Landkarte

| Schnittstelle                                           | Typ           | Für uns                                                                  |
| ------------------------------------------------------- | ------------- | ------------------------------------------------------------------------ |
| **ERiC 45.2.6.0**                                       | native C-Lib  | **Kern** — validieren, signieren, übermitteln                            |
| **v11** (Auth, TransferHeader, ELSTER-Token)            | XML           | **Pflicht** — Auth-Layer unter fast allem                                |
| **ElsterObjektspeicher (OTTER) v1.4.6**                 | REST, OpenAPI | Objekt-Up-/Download, mTLS + Custom-Header                                |
| **RABE-Belegdatenhaltung v2.3**                         | REST, OpenAPI | Belege an Formularfelder hängen (`referenzId`)                           |
| **ElsterDatenabholung v32**                             | XML (TH11)    | Bescheiddaten und Postfachnachrichten abholen                            |
| **ElsterKontoabfrage 2.1.3**                            | XML           | nice-to-have — Steuerkonto, Vorauszahlungen                              |
| **VaSt** (`Dokumentationen/VaSt-Informationen_v1.pptx`) | Konzept       | **hoch relevant** — vorausgefüllte Steuererklärung, Belegabruf über ERiC |

Nur OTTER und RABE sind echtes REST. Alles andere läuft über ERiC oder das
TH11-XML-Protokoll.

## ERiC — Erkenntnisse aus der Anbindung

Umgesetzt in [`packages/eric`](../../packages/eric/README.md).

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

Ein blockierender Aufruf im API-Prozess würde dort alle parallelen Requests ausbremsen.
Deshalb laufen die Aufrufe in einem [eigenen Prozess](../../README.md#architecture).

### Hersteller-ID

- `74931` aus dem Beispieldatensatz ist **gesperrt** → `ERIC_IO_TESTHERSTELLERID_GESPERRT`
- `99999` funktioniert als Test-ID **nur lokal** (`VALIDIERE` und `DRUCKE`-Vorschau); beim `SENDE` lehnt der ELSTER-Annahmeserver sie auch mit `Testmerker=700000004` ab (`601015001` im TransferHeader)
- Schon für Test-Sendungen braucht es eine **eigene**, im Entwicklerbereich beantragte ID
- Eine beantragte, aber noch nicht freigeschaltete ID lehnt der Testserver ebenfalls mit `601015001` ab (_HerstellerID ist nicht zugelassen_, getestet 04.12.2026 mit ERiC 44.3.6.0 und 45.2.6.0). Das TransferTicket kommt trotzdem zurück
- Mit der freigeschalteten eigenen ID nimmt der Testserver `sende_test` an (`ERIC_OK` mit Transferticket und Telenummer, getestet 06.12.2026 mit ERiC 44.3.6.0, siehe [Live-Test](#live-test-am-elster-testserver))

Die Hersteller-ID wird geprüft, **bevor** die Plausibilitätsprüfung läuft —
mit gesperrter ID bleibt der Rückgabepuffer leer und man sieht keine
Fachfehler. Nur die Schema-Validierung greift davor.

### Flags beim Senden

`ERIC_PRUEFE_HINWEISE` ist nur mit `ERIC_VALIDIERE` ohne `ERIC_SENDE` erlaubt (Entwicklerhandbuch, Anwendungsfälle EBV-5 bis EBV-8).
Mit `ERIC_SENDE` liefert ERiC `ERIC_GLOBAL_UNGUELTIGE_FLAG_KOMBINATION` (`610001218`), bevor etwas
gesendet wird. Wir senden deshalb mit `ERIC_VALIDIERE | ERIC_SENDE | ERIC_DRUCKE`.

### Bescheiddaten

Tax Tracker fordert die Bescheiddaten beim Senden der Erklärung an. Das lässt sich später nicht nachholen.
Für den Abruf brauchst du dasselbe ELSTER-Zertifikat wie beim Senden. Die Daten ersetzen den Steuerbescheid
nicht, haben keine Rechtswirkung und setzen keine Einspruchsfrist in Gang.

Bei `Bescheid=1` verlangt ERiC 45.2.6.0 für 2022 bis 2026 auch `ArtRueckuebermittlung=INTERNET`.
Ohne diese Angabe scheitert die Prüfung mit Fehler `10150`, mit und ohne Steuernummer.

### Prüfreihenfolge

```
XML-Schema  →  Hersteller-ID  →  Plausibilität (Feldregeln)
```

### Schemaprüfung bei Hinweisen

Vor dem 1. Januar 2027 prüft Tax Tracker den VZ 2026 lokal ohne Freigabedatum. Auch die PDF-Vorschau funktioniert bereits.
Die API sperrt die Übermittlung bis zum Jahreswechsel in Deutschland. Danach gilt die reguläre Prüfung mit Hinweisen.

Im [nativen Test](../../packages/eric/test/validate.ts)
löst die Beispielerklärung einen Hinweis aus. Mit einem falschen Namespace für `ESt1A` meldete ERiC 44.3.6.0
weiterhin nur diesen Hinweis (`610001003`). ERiC 45.2.6.0 meldet den Schemafehler (`610301200`).

Beim lokalen Vergleich am 26.12.2026 lieferten beide Versionen für alle 32 unveränderten Mustererklärungen
der Jahre 2022–2025 dieselben Rückgabecodes, Fehler und Hinweise. Alle acht PDF-Vorschauen gelangen.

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

### eric.log enthält Klartextdaten

ERiC protokolliert Aufrufe mit ihren Parametern auf Level INFO, z. B.
`makeElsterStnr  Steuernr. ='133/5762/0123', Landesnr. ='51', Bundesfinanzamtsnr. ='5133'`.
Das Log-Verzeichnis gehört damit zu den schützenswerten Daten: im Backend
nicht dauerhaft aufheben, nicht in Container-Images oder Backups mitnehmen.
`packages/eric/test/stnr.ts` nutzt deshalb ein temporäres Log-Verzeichnis und
löscht es am Ende.

Über `EricEinstellungSetzen` ließ sich das nicht abstellen (getestet
15.10.2026, SDK 44.3.6.0):

| Einstellung                                          | Standard | Ergebnis                                                                |
| ---------------------------------------------------- | -------- | ----------------------------------------------------------------------- |
| `log.detailed`                                       | `nein`   | `ja` vergrößert das Log; die Steuernummer steht in beiden Fällen drin   |
| `log.filter`                                         | leer     | nimmt `ERROR`, `WARN`, `FATAL` an, die Steuernummer steht trotzdem drin |
| `log.level`, `log.aktiv`, `log.ebene`, `log.maxsize` | –        | unbekannter Name (`610001860`)                                          |

`EricPruefeIBAN` schreibt die IBAN dagegen nicht ins Log. Über
`EricRegistriereLogCallback(cb, 0, NULL)` (`ericapi.h`) unterdrückt ERiC das Schreiben von
Aufrufen nach `eric.log`. Mit ERiC 45.2.6.0 blieb die Datei nach 100 Aufrufen von
`EricMakeElsterStnr` unverändert. Der Callback
läuft mit `threadsafe: false`, weil der C-Pointer bei asynchroner Auslieferung
bereits ungültig sein kann. Vor `EricBeende` wird er per `NULL` abgemeldet. `EricInitialisiere` schreibt schon vor der
Registrierung ins Log. Deshalb braucht der Dienst ein privates temporäres Verzeichnis.
`log.filter` ist im Entwicklerhandbuch nicht dokumentiert (`log.ebene` gilt nur
für Otto); gültige Einstellungen stehen in Tab. 4-1 des Entwicklerhandbuchs
(u. a. `validieren.fehler_max`/`hinweise_max` auf `1000`, Default `20`, und
`basis.test_id_erlaubt`).

### Test-IdNr sind absichtlich ungültig

Test-Identifikationsnummern mit führender Null (z. B. `07792563183` aus
`ESt_2020.xml`) haben eine bewusst falsche Prüfziffer, damit sie nicht
produktiv durchrutschen. `EricPruefeIdentifikationsMerkmal` lehnt sie korrekt
ab — sie funktionieren nur im Testmerker-Kontext eines vollständigen
Datensatzes. Nicht als Bug missverstehen.

### macOS: Gatekeeper

Die Dylibs sind nur ad-hoc signiert und tragen nach jedem Entpacken erneut das
Quarantäne-Flag. `dlopen` scheitert dann mit _library load disallowed by system
policy_. `scripts/extract-eric.ts` räumt das auf macOS selbst weg — sonst
tappt man nach jedem Re-Extract wieder hinein:

```bash
xattr -dr com.apple.quarantine vendor/eric
```

Unter Linux (Docker, CI) entfällt das.

### Container

- Basis-Image **Debian-slim**, nicht Alpine — ERiC ist gegen glibc gelinkt
- Ziel-Architektur beachten: Apple Silicon ist arm64, Docker-Deploy meist
  x86_64. Das Linux-Jar liefert nur x86_64.
- Plugins werden bei Bedarf rekursiv unter `lib/plugins/` geladen und bleiben
  bis `EricEntladePlugins` im Speicher; wir extrahieren nur das benötigte Subset
  (siehe `scripts/extract-eric.ts`)

## Lizenz und Weitergabe

Grundlage ist der Softwarehersteller-Lizenzvertrag in `lizenz.pdf` des SDK, gelesen aus ERiC 45.2.6.0 am
06.12.2026.
Das Release-Image enthält die `lizenz.pdf` der gebauten Version unter `/opt/eric/lizenz.pdf`.

| Vertrag              | Inhalt                                                                                                                                                            | Folge für Tax-Tracker                                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 4 Abs. 1           | ERiC in eigene Softwareprodukte integrieren und mit ihnen als einheitliches Produkt verbreiten, vermieten und öffentlich zugänglich machen, nur zum Zweck aus § 3 | ERiC nur zusammen mit dem ERiC-Dienst `apps/eric`                                                                                                       |
| § 4 Abs. 3           | keine Übertragung des Nutzungsrechts an Dritte, keine weitergehende Unterlizenzierung                                                                             | kein JAR, kein entpacktes SDK und kein ERiC-Base-Image an Dritte; [`LICENSE-EXCEPTION`](../../LICENSE-EXCEPTION) gewährt keine ERiC-Rechte              |
| § 4 Abs. 4, Anhang 1 | Open-Source-Komponenten (u. a. OpenSSL, Xerces, cURL, libxml2, xmlsec, PCRE2, zlib, libharu) unter ihren eigenen Lizenzen                                         | die Lizenztexte stehen in `lizenz.pdf`                                                                                                                  |
| § 5 Abs. 1, 2        | vor der Nutzung das Datenschutzschreiben aus Anhang 2 mit Bestätigung der Kenntnisnahme und den Datenschutzhinweis der Finanzverwaltung zeigen                    | `main` zeigt die Hinweise und verlangt die Bestätigung der Kenntnisnahme ([#80](https://github.com/dasultras/tax-tracker.de/pull/80))                   |
| § 15                 | Endnutzer auf die Protokolldateien hinweisen                                                                                                                      | `main` weist auf temporäre ERiC-Logs hin                                                                                                                |
| § 5 Abs. 6, 7        | die Mindestversion verwenden, keine nicht freigegebenen Updates ausliefern                                                                                        | der Release-Build bezieht die SDK-Version aus `SDK_VERSION`                                                                                             |
| § 9                  | bei Vertragsverstößen kann das LfSt ERiC unterbinden, z. B. durch Sperrung der Hersteller-ID                                                                      | Produkt-Hersteller-ID wird im Release-Build über `vars.ERIC_HERSTELLER_ID` ins API-Bundle gebacken (nicht im Repo; in Release-Logs und Bundle sichtbar) |

Ins Image gehören nur `lib/` mit den benötigten Plugins und `lizenz.pdf`. `Beispiel/` bleibt draußen: Das Linux-JAR
legt dort Testzertifikate (`test-softidnr-pse.pfx`) ab, die mit `ericdemo-python` auch in `vendor/` landen.

Vor einer Weitergabe an Dritte, etwa als öffentliches Image, braucht es:

- einen Abgleich der Hinweise und Kenntnisnahme in der App mit § 5 Abs. 1, 2 und § 15 der ausgelieferten Vertragsfassung
- den Produktivstart (siehe [Offen](#offen)); die Zulassung der [Hersteller-ID](#hersteller-id) ersetzt die übrigen
  Punkte nicht
- einen Schutz der Hersteller-ID vor Missbrauch in fremden Installationen (§ 9)
- den zur Image-Version passenden Quellcode von Tax-Tracker für jeden Empfänger nach AGPL § 6
- einen Abgleich der ausgelieferten ERiC-Version mit der gültigen Mindestversion

## Gemeinsames Release-Image

Der [Release-Workflow](../../.github/workflows/release.yml) baut auf `main` ein
`linux/amd64`-Image für Web, API und den isolierten ERiC-Dienst und veröffentlicht es im Paket
`ghcr.io/dasultras/tax-tracker.de`. Der Anwendungscode bestimmt die SDK-Version über `SDK_VERSION` in
[`ffi.ts`](../../packages/eric/src/ffi.ts). Die Image-Tags folgen der Version von Tax-Tracker.

1. Das unveränderte `ERiC-<version>-Linux-x86_64.jar` aus dem Release `<version>` im privaten SDK-Repo laden.
2. Das SDK entpacken und Major.Minor aus `include/ericversion.h` mit der angeforderten Version abgleichen.
3. `bun run test:native` ausführen und das Image mit `lib/`, `lizenz.pdf` und der Hersteller-ID aus `vars.ERIC_HERSTELLER_ID` bauen.
4. Vor dem Push alle drei Prozesse starten, eine synthetische Erklärung validieren, das API-Bundle auf die eingebrannte Hersteller-ID und das Image auf `.pfx` prüfen.

Pull Requests prüfen die Docker-Build-Stages der App und die Compose-Konfiguration. Der Release-Job bezieht das
SDK in der geschützten Umgebung `eric`. Er exportiert keine SDK-Layer in den Actions-Cache.

Für den Release-Build:

1. Im privaten SDK-Repo ein Release mit dem SDK-Tag und dem unveränderten JAR als Asset hinterlegen.
2. Die Variable `ERIC_HERSTELLER_ID` (5-stellig, nicht `99999`/`74931`) sowie im auf `main` beschränkten Environment
   `eric` die Variable `ERIC_SDK_REPO` (`<owner>/<repo>`) und das Secret `ERIC_SDK_TOKEN` hinterlegen. Ein Fine-grained
   Token mit `Contents: read` für das SDK-Repo reicht.
3. Den Release-Workflow auf `main` ausführen. Für GHCR verwendet er den `GITHUB_TOKEN` des App-Repos.

Wenn `release-please` das GitHub-Release angelegt hat und der anschließende Job `publish` fehlschlägt, wähle nach
der Korrektur **Re-run failed jobs** im ursprünglichen Actions-Lauf. Der Job übernimmt so die Release-Version
aus dem erfolgreichen `release-please`-Job und veröffentlicht auch den Versions-Tag und `:latest`.

## Testzertifikate

`Dokumentationen/Test_Zertifikate/`, PIN für alle: `123456`. Funktionieren nur
mit gesetztem Testmerker; ohne Testmerker provozieren sie einen serverseitigen
Fehler. Laut beiliegendem Readme nicht weitergeben.

| Datei                   | Inhalt                                |
| ----------------------- | ------------------------------------- |
| `test-soft-pse.pfx`     | persönlich, mit Steuernummer          |
| `test-softidnr-pse.pfx` | persönlich, mit Identifikationsnummer |
| `test-softorg-pse.pfx`  | Organisationszertifikat               |

## Live-Test am ELSTER-Testserver

`e2e/elster-live.e2e.ts` sendet über die App (Zertifikats-Upload, Bestätigung, PIN) eine synthetische ESt 2025 mit `Testmerker=700000004`.
Statt des Mocks startet `ELSTER_LIVE=1` den echten ERiC-Service mit zufälligem `CERT_KEY`; DB, Dev-OIDC und S3 sind wegwerfbar.
Mit `ELSTER_LIVE=1` wählt Playwright ausschließlich diesen Spec und erstellt keine Traces oder Videos. Die reguläre CI überspringt ihn.
Setze `ERIC_HERSTELLER_ID` und `ERIC_LIB_DIR` im Prozess, bevor du den Test startest.

```sh
docker compose --env-file /dev/null -f compose.dev.yml --profile s3 up -d --wait oidc s3
ELSTER_LIVE=1 TEST_S3=1 ERIC_TEST_ID_ERLAUBT=true \
  ELSTER_TEST_PFX="$PWD/vendor/eric/ERiC-45.2.6.0/Linux-x86_64/Beispiel/ericdemo-python/test-softidnr-pse.pfx" \
  bun --no-env-file run test:e2e elster-live
```

Ergebnis vom 06.12.2026 (ERiC 44.3.6.0, `test-softidnr-pse.pfx`, Testfinanzamt `1096`):

| Punkt                                                          | Stand                                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Annahme `sende_test` am Testserver                             | belegt: `ERIC_OK`, Status „Letzte Testübermittlung“                                 |
| `transferticket`, `telenummer` gespeichert                     | belegt                                                                              |
| Protokoll-PDF verschlüsselt in S3, über die App herunterladbar | belegt: S3-Objekt ohne `%PDF`, Download beginnt mit `%PDF-`                         |
| `eric.log` nach Prozessende gelöscht                           | belegt: Playwright entfernt sein temporäres ERiC-Verzeichnis beim Beenden           |
| Neuaufnahme ohne Steuernummer (`OrdNrArt=O`, mit IdNr)         | belegt am Testserver                                                                |
| Neuaufnahme ohne Steuernummer und ohne IdNr                    | belegt im nativen ERiC-Test am Testserver (`ERIC_OK`, TransferHeader-Code `0`)      |
| NDH-Routing (`Ziel=CS`, `Empfaenger id="F"`)                   | Annahme belegt; Weiterleitung an das Finanzamt ist vom Client aus nicht beobachtbar |
| PIN nirgends persistiert, keine Mutationen nach echtem `sende` | simuliert (`apps/api/src/routes/tax-validation.test.ts`)                            |

Der zweite Test im selben Spec ruft Belege ab (Datenart `ElsterVaStDaten`) und übernimmt sie über die Vorschau.
Als Dateninhaber dienen die Test-IdNrn. aus dem Entwicklerhandbuch, Kap. 15.6. Sie gelten nur mit Testmerker.

Ergebnis vom 23.12.2026 (ERiC 44.3.6.0, `test-softidnr-pse.pfx`):

| Punkt                                 | Stand                                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Anfrage, Abholung und Entschlüsselung | belegt für die VZ 2022–2025 mit 6 Test-IdNrn.; die übrigen 14 der ersten 20 sind für dieses Zertifikat nicht freigegeben |
| Zeichensätze                          | belegt: Belege kommen gemischt in UTF-8 und ISO-8859-15                                                                  |
| Freischaltung (`SpezRechtTeilnahme`)  | Annahme belegt, Antwort `371015224` (Berechtigung besteht bereits); eine erstmalige Freischaltung ist nicht getestet     |
| Rückgabecodes                         | Der Abruf antwortet mit alten Nummern (`080070313`), die Freischaltung mit neuen (`371015224`)                           |
| Erneuter Abruf                        | belegt: gleiche Beleg-IDs, die App erkennt übernommene Belege                                                            |

## Offen

- Einen Belegabruf mit einem echten Konto testen, einschließlich der erstmaligen Freischaltung.
- Die Softwarehersteller-Zulassung liegt vor. Der Produktivstart und eine verbindliche Übermittlung stehen noch aus.
