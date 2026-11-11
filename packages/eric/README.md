# @tax-tracker/eric

Minimale `bun:ffi`-Anbindung an ERiC (ElsterRichClient) 44.3.6.0.

ERiC ist eine native C-Bibliothek. Das ausgelieferte `.jar` ist nur das
Distributionsformat (signiertes Zip) - es wird **nicht** als Java-Library
eingebunden. Wir laden `libericapi.dylib`/`.so` direkt per `dlopen`, analog
zum mitgelieferten Python-Beispiel (`ctypes`). Keine JVM, kein JNI.

## Einrichten

```bash
bun run eric:extract     # entpackt die nativen Libs nach vendor/eric/
```

Erwartet die SDK-Jars unter `docs/Elster/`. Auf macOS entfernt das
Script anschliessend das Quarantaeneflag - ohne das verweigert Gatekeeper das
Laden der ad-hoc signierten Dylibs (`library load disallowed by system policy`).

Extrahiert wird nur ein Plugin-Subset (ESt, EUER, KapESt). Weitere Steuerarten
in `scripts/extract-eric.sh` ergaenzen.

## Nutzung

```ts
import { getEric, Flag } from "@tax-tracker/eric";

using eric = getEric();
const r = eric.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE | Flag.PRUEFE_HINWEISE);

if (!r.ok) {
  for (const f of r.fehler) {
    console.log(f.feldkennung, "Zeile", f.vordruckZeilennummer, f.text);
  }
}
```

## Logging and input safety

Without an explicit log path, each instance creates a private temporary directory
with no access for other users. `close()`, `closeEric()` and `Symbol.dispose` remove
these logs; failed initialization also removes the temporary directory. Closing the
shared instance clears the cache, so the next `getEric()` initializes a new instance.
Use `using` or `try`/`finally` to close instances. A forced process termination can
leave temporary logs behind.

ERiC logs tax numbers in plain text. If you pass a log directory explicitly, its
permissions, retention and cleanup are your responsibility; the wrapper never
deletes caller-owned directories. Do not put persistent logs in the checkout.

Strings containing embedded null characters throw `TypeError` before their content
reaches ERiC. This also applies to the boolean identifier checks.

## Tests

```bash
bun run --cwd packages/eric checks      # formale Pruefungen (IdNr, StNr, IBAN, BIC)
bun run --cwd packages/eric validate    # Plausibilitaetspruefung ESt_2020
bun run --cwd packages/eric behaviour   # Lebenszyklus, Durchsatz, Nebenlaeufigkeit
bun run --cwd packages/eric stnr        # echte Steuernummer interaktiv pruefen (temporaeres Log, maskierte Ausgabe)
```

`bun run test:native` also checks all C-string boundaries, private log cleanup,
failed initialization and shared-instance reuse. Validation tests assert native
error/hint content and field mappings, not only return codes. `bun run test` runs
the SDK-independent string-encoding and parser tests.

## Gemessenes Verhalten

| Beobachtung | Wert | Konsequenz |
| --- | --- | --- |
| `EricInitialisiere` | 18ms kalt, 2ms warm | unkritisch |
| Validierung ESt_2020 | ~55-70ms | blockiert den Event-Loop |
| 10 "parallele" Aufrufe | 582ms (seriell) | kein Nebenlauf innerhalb eines Prozesses |
| Zweite Instanz | `ERIC_GLOBAL_MEHRFACHE_INITIALISIERUNG` | genau eine Instanz je Prozess |
| RSS nach 50 Validierungen | 106 MB | stabil, keine Leaks erkennbar |

Daraus folgt der Zuschnitt fuers Backend: ERiC laeuft **nicht** inline im
Elysia-Prozess, sondern in einem eigenen Service mit serialisierter Queue bzw.
einem Pool aus mehreren Prozessen.

## Hersteller-ID

Der Beispieldatensatz nutzt `74931` - diese ID ist gesperrt
(`ERIC_IO_TESTHERSTELLERID_GESPERRT`). Die Tests setzen die Test-ID `99999`
ein, ueberschreibbar per `ERIC_HERSTELLER_ID`. Fuer den Produktivbetrieb ist
eine eigene, im Entwicklerbereich beantragte Hersteller-ID noetig.

## Test-IdNr

Test-Identifikationsnummern mit fuehrender Null (z.B. `07792563183` aus
`ESt_2020.xml`) sind absichtlich pruefziffern-ungueltig.
`EricPruefeIdentifikationsMerkmal` lehnt sie korrekt ab - sie funktionieren nur
im Testmerker-Kontext eines vollstaendigen Datensatzes.

## Umgebungsvariablen

| Variable | Default |
| --- | --- |
| `ERIC_LIB_DIR` | `vendor/eric/ERiC-<version>/<platform>/lib` |
| `ERIC_VERSION` | `44.3.6.0` |
| `ERIC_LOG_DIR` | Private temporary directory, removed on close (native tests only) |
| `ERIC_HERSTELLER_ID` | `99999` (nur Tests) |
