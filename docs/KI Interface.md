# KI Interface

Ein Client braucht nur die Adresse `https://<deine-domain>/mcp`. Der Server stellt 19 Tools über stateless
Streamable HTTP bereit. Die verfügbaren Tools hängen von den freigegebenen Scopes ab. Das Modell kann alle
Erfassungsschritte allein mit Tools durchführen. Ein installierter Skill ist dafür nicht erforderlich.

## Verbinden und Autorisierung

Füge die Adresse als Custom Connector hinzu, etwa in
[Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).
Der Client sendet `Accept: application/json, text/event-stream`.
Ohne gültiges Access Token verweist die Antwort `401` im Header `WWW-Authenticate` auf die Protected Resource
Metadata. Dort findet der Client den Authorization Server.

Der Client wählt den Registrierungsweg. Die [MCP-Spezifikation zur Clientregistrierung](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration)
empfiehlt zuerst bekannte Client-Daten, dann Client ID Metadata Documents (CIMD). Für ältere Clients bietet der
Server zusätzlich Dynamic Client Registration (DCR) an. Die Discovery nennt dann einen `registration_endpoint`.
`MCP_ALLOW_DCR=false` entfernt diesen Eintrag und sperrt neue Registrierungen. CIMD und bestehende Clients bleiben aktiv.

DCR ist öffentlich, und Clients wählen ihren Namen selbst. `/consent` kennzeichnet ihre Identität als ungeprüft.
Prüfe vor der Freigabe die angezeigte Weiterleitungsadresse und die
Berechtigungen. Better Auth begrenzt die Registrierung auf fünf Versuche pro Minute und API-Prozess.
Das Limit gilt für alle Clients dieses Prozesses zusammen. Bei `429` die Wartezeit in `X-Retry-After` beachten.
Bei mehreren Instanzen sollte der vorgeschaltete Proxy die Anfragen zusätzlich begrenzen.

Eine Registrierung liefert eine Client-ID. Zugriff auf Nutzerdaten erfordert ein freigeschaltetes Konto,
Authorization Code mit S256-PKCE und die Zustimmung unter `/consent`. Der Client sendet das Access Token als
`Authorization: Bearer <token>`. Die API prüft den Origin und die Kontofreigabe. Die
[Datenklassen](Datenmodell.md#1-datenklassen--sicherheitsgrenzen) begrenzen den Zugriff auf Steuerdaten.

| Scope            | Zugriff                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp:status`     | Für jede Verbindung erforderlich. Erlaubt `get_system_status`.                                                                                                                                                      |
| `mcp:tax:read`   | Steuerjahre, Profilstatus, Kalender, Einträge, Belegmetadaten, Jahreswerte und Schemata lesen. Dazu gehört, ob ein gültiges ELSTER-Zertifikat vorliegt und die aktuellen ELSTER-Datenschutzhinweise bestätigt sind. |
| `mcp:tax:write`  | Einträge, Kalender und Jahresangaben ändern, Schemata abrufen und mit ERiC prüfen                                                                                                                                   |
| `offline_access` | Refresh Token für Clients mit dem Grant `refresh_token`                                                                                                                                                             |

Ohne `scope` gilt bei der Autorisierung immer `mcp:status mcp:tax:read`. Das ist auch die Basis für DCR ohne `scope`.
Bei einer expliziten Liste ergänzt die Registrierung den erforderlichen Scope `mcp:status`.
Beim Autorisieren muss die Liste alle gewünschten Scopes einschließlich `mcp:status` enthalten.
CIMD- und DCR-Clients erhalten `mcp:tax:write` nur mit deiner ausdrücklichen Zustimmung.
Ein DCR-Client mit Schreibzugriff muss bei beiden Schritten die benötigten Scopes angeben, etwa
`mcp:status mcp:tax:read mcp:tax:write`. Eine spätere Erweiterung über die registrierten Scopes hinaus führt zu
`invalid_scope`. Der Client muss sich dafür erneut registrieren. Die App begrenzt die registrierten Scopes
ausdrücklich, weil [Better Auth](https://better-auth.com/docs/plugins/oauth-provider/clients) sonst die gesamte
erlaubte Liste speichert.

Für eine Verbindung ohne erneute Anmeldung geben DCR- und CIMD-Clients in `grant_types` die Werte
`authorization_code` und `refresh_token` an. Bei DCR ergänzt der Server dann `offline_access` in der
registrierten Scope-Liste, auch wenn `scope` fehlt oder nur Tool-Scopes enthält. Der Client muss
`offline_access` bei der Autorisierung anfordern. Erst mit deiner Zustimmung erhält er ein Refresh Token.
Fehlt `offline_access` bei einer älteren DCR-Client-ID, muss sich der Client neu registrieren und erneut um Zustimmung bitten.

Das Access Token gilt eine Stunde. Zum Verlängern sendet der Client `grant_type=refresh_token` mit
`client_id`, `refresh_token` und derselben `resource` an den Token Endpoint. Er speichert beide neuen Tokens
zusammen. Jedes neue Refresh Token gilt wieder 30 Tage. Der Client darf pro Credential immer nur einen Refresh
gleichzeitig ausführen. Erkennt der Server ein bereits rotiertes Refresh Token als Replay, macht er auch den
Nachfolger ungültig.

Claude und Codex haben sich in früheren Live-Tests über CIMD verbunden. Der DCR-Test mit Playwright umfasst
Registrierung, Anmeldung, Freigabe und Ablehnung. Ein vollständiger Live-Test mit Muse und ChatGPT Web steht aus.
Für einen Test über einen Tunnel müssen `BETTER_AUTH_URL` und `WEB_ORIGIN` der öffentlichen Origin entsprechen.
Beim Anmeldedienst muss die zugehörige Callback-URL eingetragen sein.

## Karten im Chat

Unterstützt dein Client [MCP Apps](decisions/0015-karten-im-chat-mit-mcp-apps.md), zeigt `get_year_status` die
Steuerjahre oder die Übersicht für ein Jahr. Mit Schreibrecht kannst du in einem offenen Jahr
„Offene Angaben klären“ oder „Jahresangaben bearbeiten“ wählen. Den Beruf aus dem Vorjahr übernimmst du
per Klick. Nach „Ja“ oder „Nein“ erscheint rechts ein Pfeil. Damit nimmst du nur diese Antwort zurück.
„Rest trifft nicht zu“ füllt nur die offenen Felder im jeweiligen Bereich aus.
Unter „Anlage KAP“ kannst du bei einer Bankbescheinigung auch den Steuerabzug prüfen lassen.
Web und Chat zählen dieselben fünf Bereiche. 0 € und „Nein“ zählen als Antworten.
„Änderungen prüfen“ zeigt dir vor dem Speichern jede Änderung einzeln.
Die Karte zeigt die letzte ELSTER-Prüfung und startet keine neue.

Nach `add_entry` oder `update_entry` kannst du den Eintrag bearbeiten oder nach Bestätigung löschen.
Die Karte übergibt bei beiden Aktionen `expected_updated_at`, damit du keine neuere Fassung überschreibst.
Ohne Leserecht siehst du nur die Speicherbestätigung.

`get_kalender` liefert immer das ganze Jahr. Mit `monat` (1 bis 12) wählst du den Startmonat der Karte.
Markiere Tage für eine Ausnahme oder wiederhole die gewählten Wochentage bis Jahresende.
Die Karte markiert nur bundesweite Feiertage. Ist dein Bundesland bekannt, zieht die Jahressumme regionale
Feiertage von den Fahrt- und Homeoffice-Tagen aus Wochenregeln ab. Deine Ausnahmen haben Vorrang.

Die Karte `get_antraege(jahr)` zeigt Sparzulage, Kirchensteuer auf Kapitalerträge, Günstigerprüfung und
Verlustfeststellung. Das Info-Symbol erklärt die Folgen.
In der Tool-Antwort nennt `offen` die unbeantworteten Felder. Bei diesen Feldern ist `false` der
Standardwert. Erst wenn das Feld in `offen` fehlt, bedeutet `false` „Nein“.
Hast du im Vorjahr die Sparzulage beantragt und die Erklärung nachweislich abgegeben, fragen
`get_antraege` und der Jahrescheck über `sparzulageHinweis` nach vermögenswirksamen Leistungen.
Die Frage entfällt nach deiner Entscheidung. Nimmst du die Antwort zurück und speicherst,
zeigt die Karte die Frage wieder. Der Abgleich mit Religion und Bankbescheinigungen
sowie der Hinweis aus einer VL-Bescheinigung bleiben in der Web-App.

Den Verzicht auf Verlustrücktrag bestätigst du im Chat.
Bei `get_profile_status` führt „Einrichtung fortsetzen“ zum nächsten offenen Schritt (`setupUrl`).
„Profil ändern“ (`profileUrl`) und „Zertifikate verwalten“ (`certificateUrl`) bleiben auch danach verfügbar.
`filled` zeigt ausgefüllte Bereiche. Welche Angaben Pflicht sind, siehst du im Profil.
Aus `hasCertificate=false` lässt sich kein Grund ableiten.

`get_bescheinigungen(jahr)` zeigt die von ELSTER übernommenen Einträge. Auf der geschützten Seite rufst du
Bescheinigungen ab, vergleichst die Werte und wählst aus, was du übernehmen möchtest.

Über `list_documents(jahr)` kannst du Rechnungen in der Karte hochladen. Für Lohnsteuerbescheinigungen und
Bescheide öffnest du selbst `documentsUrl`. Wähle zuerst „Vertraulich (B)“ und dann die Datei.
Die Dateiauswahl startet den Upload sofort.

Die KI zeigt dir die geschützten Links. Nur du öffnest sie und gibst persönliche Daten ein.
Die Links erfordern eine Anmeldung in der Web-App. Ohne Link-Unterstützung kannst du die Adresse kopieren.
Wenn du zum Chat zurückkehrst, laden die Karten den aktuellen Stand, solange du keine ungespeicherte Auswahl hast.

Beim erneuten Öffnen laden auch Eintrag und Kalender den aktuellen Stand. Schlägt das fehl,
siehst du die gespeicherte Antwort und kannst sie nur lesen. Die Jahresübersicht bleibt auf dem Stand der Anfrage.

Ohne Schreibrecht, bei gesperrtem Jahr oder ohne Tool-Aufrufe aus der Karte kannst du die Daten nur ansehen.
Clients ohne MCP Apps erhalten die gewohnte Textantwort.

## Einträge erfassen

1. Steuerjahr und Eintragsart klären. `get_entry_schema` mit etwa `{"kind":"n.arbeitsmittel","jahr":2024}` aufrufen.
   Ohne `jahr` fasst der Server die Regeln für alle unterstützten Jahre zusammen.
2. `payloadSchema` und `datumRequired` prüfen. `regeln`, `rueckfragen` und `nachweise` helfen bei fehlenden Angaben.
   `beispielPayload` zeigt bei ausgewählten Arten mit Jahr ein fiktives Beispiel. Keine Beispielwerte übernehmen.
   Allgemeine Informationen anhand von `normen` belegen. Offene Rechtsfragen an befugte Personen verweisen.
3. `add_entry` oder `update_entry` mit Beträgen in ganzen Cent aufrufen. Ein unbekanntes optionales Datum weglassen.
   Bei Arbeitsmitteln das Kaufdatum erfragen. `herkunft: "beleg"` ist auch ohne Upload möglich.
   `list_documents` zeigt nur Metadaten. Eine Verknüpfung über `document_id` vorab bestätigen lassen.
4. Zum Wiederholen einer Anlage denselben `idempotency_key` und dieselben Daten senden. Bei Änderungen
   `updatedAt` aus `list_entries` als `expected_updated_at` übergeben. So erkennt der Server parallele Änderungen.

`get_profile_status` liefert unter `wohnorte` neutrale Namen, IDs und Zeiträume. `filled.adresse` gilt für die ganze Liste.
Übernimm für jeden Arbeitsweg (`n.wege`) die `staette_id` und `wohnort_id` aus `get_kalender.strecken`.
Fehlt die ID bei einem älteren Client, verwendet der Server beim Anlegen die aktuelle Adresse.
Bei Änderungen und wiederholten Anfragen bleibt der Arbeitsweg an denselben Wohnort gebunden.
Fahrtage ohne Wohnort zählen nur bei der Stätte. Korrigiere die Zeiträume im Profil der Web-App.
Anschriften und Entfernungsvorschläge bleiben privat.

Der Kalender zählt pro Tag eine Tagesart. Treffen eine Fahrt- und eine Homeoffice-Regel aufeinander, zählt
die Fahrt. Gemischte Tage, für die beide Pauschalen in Betracht kommen, müssen gesondert geprüft werden.

`get_jahreswerte` liefert Beträge, Fristen und Quellen. `get_year_status` zeigt die aus den erfassten Fakten
abgeleitete Vorschau. Bei freiwilliger Abgabe entspricht `festsetzungBis` der Antragsfrist. Bei Pflichtabgabe
steht die reguläre Abgabefrist in `frist`. Anträge und Verzichtserklärungen nur nach ausdrücklicher Auswahl
über `update_year_angaben` setzen. Profilangaben und die Übermittlung an das Finanzamt bleiben in der Web-App.

Clients mit Resource-Support finden den Leitfaden unter `tax-tracker://guide`. Für
`tax-tracker://reference/{topic}` gibt es `anlage-n`, `anlage-kap`, `anlage-so`, `sonderausgaben-vorsorge` und
`fristen-verfahren`. Die Prompts `eintrag_erfassen`, `kalender_einrichten` und `jahr_pruefen` führen durch die Abläufe.

## Jahresangaben und Versand

Mit `jahr` liefert `get_year_status` den Jahrescheck. `jahrescheck.abschnitte` zeigt je Bereich
`beantwortet` und `gesamt`. `jahrescheck.offen` enthält alle unvollständigen Bereiche, auch optionale.
Die Anlage KAP kann trotz drei Antworten offen bleiben. Web und Chat zeigen den Grund am Formular.
Ohne KAP-Eintrag fehlt der Antrag auf Günstigerprüfung im XML. Darauf weist auch
`get_antraege` mit `guenstigerHinweis` hin. Fehler und Hinweise stehen in `serverMeldungen`.
Ohne Karte geht der Prompt `jahr_pruefen` zuerst die offenen Fragen aus `jahrescheck.relevant` durch.
Fehlt dein Beruf, kann `jahrescheck.beruf` den Wert aus dem Vorjahr vorschlagen.
Geschwärzte Vorschläge entfallen. Über `yearUrl` kannst du den Beruf selbst eintragen.
Bei einer Lohnsteuerbescheinigung fragt der Chat nach dem ELStAM-Freibetrag, bei bescheinigten
Kapitalerträgen nach der Anlage KAP. Hast du im Vorjahr die Verlustfeststellung ausgewählt,
fragt er nach dem Bescheid.

`update_year_angaben` ändert nur die angegebenen Felder. `true` setzt „Ja“, `false` ein ausdrückliches
„Nein“. Mit `{"jahr":2026,"zuruecknehmen":["kap.ueberpruefung"]}` öffnest du nur die Frage zum
Steuerabzug. Die Antwort zur Günstigerprüfung bleibt erhalten. Wer dasselbe Feld im selben Aufruf
setzt und zurücknimmt, erhält den Fehler `422`.

Bei `elstam_freibetrag` und `verlust.vortrag_festgestellt` öffnet auch `null` die Frage erneut.
Bei `kap.sparer_pb_nicht_erklaert_cent` bedeutet `null` dagegen „Trifft nicht zu“. Mit `0` gibst du
0 € an. Nur `zuruecknehmen` öffnet die Frage zum Betrag wieder.
Anträge und Verzicht vor der Bestätigung erklären. Bereits auf der Karte gespeicherte Änderungen
im Chat nicht erneut setzen.

Über `yearUrl` ergänzt du Freitext und ab 2026 auch den Verkaufserlös für länger als ein Jahr gehaltene
Kryptowerte. Über `declarationUrl` siehst du die PDF-Vorschau oder ein vorhandenes
Protokoll. Nur du kannst die Erklärung senden.

`submission` zeigt die letzte Prüfung. Für den Versand zählt `versand.status`.

- `uebermittelt` bedeutet, dass ERiC die Übermittlung bestätigt hat oder du den Eingang bestätigt hast.
  Das Jahr ist schreibgeschützt.
- `unklar` bedeutet, dass die Übermittlung noch läuft oder ihr Ausgang offen ist. Sende nicht erneut.
  Bleibt der Ausgang unklar, kläre den Eingang mit dem Finanzamt und trage das Ergebnis unter „Erklärung“ ein.
- `offen` gilt auch nach Testversand, Ablehnung oder Freigabe. Dann ist `versand.am` leer (`null`).
  Sonst steht dort der Zeitpunkt des Versuchs.

## Quellen prüfen und aktualisieren

Jede Quelle in [mcp-reference.ts](../apps/api/src/mcp-reference.ts) nennt Norm, URL, die geprüften Steuerjahre
`von` und `bis` sowie das fachliche Prüfdatum `geprueftAm` im Format `JJJJ-MM-TT`. Diese Jahre beschreiben die
Abdeckung in Tax-Tracker. Ein aktueller Gesetzestext kann bereits spätere Änderungen enthalten.
Beträge und Stichtage stammen aus [jahreswerte.ts](../packages/shared/src/steuer/jahreswerte.ts).

Ein Prüfauftrag für einen Agenten kann vierteljährlich und vor der Freigabe eines neuen Steuerjahrs so aussehen.

1. Alle `normen` aus `get_entry_schema` und `get_jahreswerte` ohne Jahresfilter sammeln. Auch die Quellen der
   fünf Resources prüfen. Nach URL und Zeitraum zusammenfassen und mit den ältesten Prüfdaten beginnen.
2. Regel, Ausnahmen und Zahlen mit der amtlichen Jahresfassung, einschlägigen BMF-Schreiben und gegebenenfalls
   Rechtsprechung abgleichen. Eine erreichbare URL allein belegt den Inhalt nicht. Unklare Punkte mit Fundstelle
   melden und das bisherige Prüfdatum stehen lassen.
3. Geänderte Regeln nach Steuerjahr trennen. Nur die geprüften Quellen datieren. Dazu `geprueftAm` im dritten
   Argument von `source` setzen. Den gemeinsamen Stand `reviewed` erst nach einer vollständigen Prüfung ändern.
   Ausschließlich allgemeine Informationen und fiktive Beispiele übernehmen.
4. Für Jahreswechsel und Grenzwerte Tests ergänzen. `bun run --cwd=apps/api test src/mcp-reference.test.ts src/mcp.test.ts`
   sowie bei Rechenänderungen `bun test packages/shared/src/steuer` ausführen. Änderungen mit Fundstellen und
   noch offenen Fragen zur Prüfung vorlegen.
