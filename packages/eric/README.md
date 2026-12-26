# @tax-tracker/eric

A `bun:ffi` binding for the native ELSTER library. The [ERiC notes](../../docs/Elster/ERiC.md#eric--erkenntnisse-aus-der-anbindung)
document the SDK format, runtime constraints and measurements.

## Setup

Download the SDK for the extraction host from the ELSTER developer portal and place its JAR in the Git-ignored `docs/Elster/Downloads/` directory.
Use `ERiC-45.2.6.0-Linux-x86_64.jar` on Linux, including for Docker deployments, or
`ERiC-45.2.6.0-Darwin-universal.jar` for local tests on macOS. Run this from the repository root.

```bash
JAR_DIR=docs/Elster/Downloads bun run eric:extract
```

The script extracts the native libraries and selected plugins to `vendor/eric/`. On macOS it also clears the
[quarantine attribute](../../docs/Elster/ERiC.md#macos-gatekeeper).

## Usage

```ts
import { ERIC, Flag, getEric } from "@tax-tracker/eric";

using eric = getEric();
const result = eric.bearbeiteVorgang(xml, "ESt_2025", Flag.VALIDIERE | Flag.PRUEFE_HINWEISE);
const valid = result.fehler.length === 0 && (result.code === ERIC.ERIC_OK || result.code === ERIC.ERIC_GLOBAL_HINWEISE);
```

Add `Flag.DRUCKE` and pass `{ druck: { vorschau: true } }` to receive the preview as
`result.pdf` in memory.

## Logging and input safety

Without an explicit log path, each instance creates a private temporary directory
with no access for other users. `close()`, `closeEric()` and `Symbol.dispose` remove
these logs; failed initialization also removes the temporary directory. Closing the
shared instance clears the cache, so the next `getEric()` initializes a new instance.
Use `using` or `try`/`finally` to close instances. A forced process termination can
leave temporary logs behind.

The log callback discards messages that can contain plaintext tax numbers and
disables file logging after initialization. The caller owns cleanup of any
explicit log directory.

Strings containing embedded null characters throw `TypeError` before their content
reaches ERiC. This also applies to the boolean identifier checks.

## Tests

```bash
bun run --cwd packages/eric checks      # Formal checks for IdNr, StNr, IBAN and BIC
bun run --cwd packages/eric validate    # ESt_2020 plausibility check
bun run --cwd packages/eric behaviour   # Lifecycle, throughput and concurrency
bun run --cwd packages/eric stnr        # Interactive tax number check with masked output and temporary logs
bun run --cwd packages/eric send-test   # Opt-in test submission to ELSTER with Testmerker 700000004
```

`bun run test:native` checks C-string boundaries, private log cleanup, failed
initialization, shared-instance reuse, native validation messages, in-memory
PDF previews for ESt 2022–2025 and the certificate and server answer bindings. `bun run test` runs SDK-independent tests.

## Environment variables

| Variable               | Default                                     | Purpose                                                                                                    |
| ---------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ERIC_LIB_DIR`         | `vendor/eric/ERiC-<version>/<platform>/lib` | Native library directory                                                                                   |
| `ERIC_VERSION`         | `45.2.6.0`                                  | SDK version used for extraction and default library lookup                                                 |
| `ERIC_LOG_DIR`         | Private temporary directory                 | Choose a log directory in native tests                                                                     |
| `ERIC_HERSTELLER_ID`   | `99999`                                     | Own [manufacturer ID](../../docs/Elster/ERiC.md#hersteller-id), required for sending                       |
| `ERIC_TEST_PFX`        | –                                           | Test certificate path for `test:native` and `send-test`                                                    |
| `ERIC_TEST_PIN`        | –                                           | PIN of `ERIC_TEST_PFX`                                                                                     |
| `ERIC_TEST_ID_ERLAUBT` | `false`                                     | Accept test identification numbers in `pruefeIdNr`. Full declaration validation uses the XML `Testmerker`. |
