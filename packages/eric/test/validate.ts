/**
 * Plausibilitaetspruefung eines echten ESt-Datensatzes ueber EricBearbeiteVorgang.
 * Nur VALIDIERE - es wird nichts an ELSTER gesendet.
 *
 * Die Hersteller-ID im Beispieldatensatz (74931) ist gesperrt. Wir setzen die
 * Test-Hersteller-ID 99999 ein; fuer den Produktivbetrieb wird eine eigene
 * Hersteller-ID benoetigt (ERIC_HERSTELLER_ID).
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { Eric, Flag, type Meldung, type VorgangResult } from "../src/index";
import { resolveLibDir } from "../src/ffi";

const logDir = process.env.ERIC_LOG_DIR;
const herstellerId = process.env.ERIC_HERSTELLER_ID ?? "99999";
if (logDir) await Bun.$`mkdir -p ${logDir}`.quiet();

const roh = await Bun.file(join(resolveLibDir(), "..", "Beispiel", "ericdemo-python", "ESt_2020.xml")).text();
const xml = roh.replace(/<HerstellerID>[\s\S]*?<\/HerstellerID>/, `<HerstellerID>${herstellerId}</HerstellerID>`);

const eric = new Eric(logDir);
let fehlgeschlagen = 0;

function report(
  titel: string,
  r: VorgangResult,
  erwartet: string,
  expectedMessage?: Pick<Meldung, "feldkennung" | "vordruckZeilennummer" | "fehlerId">,
) {
  const trifft = r.codeName === erwartet;
  if (!trifft) fehlgeschlagen++;
  const kind = erwartet === "ERIC_GLOBAL_HINWEISE" ? "hinweis" : "fehler";
  const messages = kind === "fehler" ? r.fehler : r.hinweise;
  if (erwartet === "ERIC_GLOBAL_PRUEF_FEHLER" || erwartet === "ERIC_GLOBAL_HINWEISE") {
    assert.ok(messages.length > 0, `${titel}: missing ${kind} messages`);
    for (const message of messages) {
      assert.equal(message.art, kind);
      assert.ok(message.fehlerId, `${titel}: missing message ID`);
      assert.ok(message.text.trim(), `${titel}: missing message text`);
    }
  }
  if (expectedMessage) {
    const actual = messages.find((message) => message.fehlerId === expectedMessage.fehlerId);
    assert.ok(actual, `${titel}: missing ${expectedMessage.fehlerId}`);
    const { feldkennung, vordruckZeilennummer, fehlerId } = actual;
    assert.deepEqual({ feldkennung, vordruckZeilennummer, fehlerId }, expectedMessage);
  }
  console.log(`\n${trifft ? "  ok" : "FAIL"}  ${titel}`);
  console.log(`        ${r.codeName} (${r.code})${trifft ? "" : `  erwartet: ${erwartet}`}`);
  for (const m of [...r.fehler, ...r.hinweise]) {
    console.log(`        [${m.art}] ${m.feldkennung ?? "-"} Zeile ${m.vordruckZeilennummer ?? "-"} (${m.fehlerId})`);
    console.log(`               ${m.text.slice(0, 120)}`);
  }
}

try {
  console.log(`Hersteller-ID: ${herstellerId}`);

  report("Beispieldatensatz unveraendert", eric.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE), "ERIC_OK");

  report(
    "Ungueltiges Datum (32.13.1955)",
    eric.bearbeiteVorgang(xml.replace("05.05.1955", "32.13.1955"), "ESt_2020", Flag.VALIDIERE),
    "ERIC_GLOBAL_PRUEF_FEHLER",
    { feldkennung: "E0100401", vordruckZeilennummer: "7", fehlerId: "datumFormatFalsch" },
  );

  report(
    "Text statt Betrag im Bruttoarbeitslohn",
    eric.bearbeiteVorgang(
      xml.replace("<E0200201>30000</E0200201>", "<E0200201>dreissigtausend</E0200201>"),
      "ESt_2020",
      Flag.VALIDIERE,
    ),
    "ERIC_GLOBAL_PRUEF_FEHLER",
    { feldkennung: "E0200201", vordruckZeilennummer: "6", fehlerId: "zahlHatUngueltigeZeichen" },
  );

  report(
    "Ungueltige IBAN",
    eric.bearbeiteVorgang(xml.replace("DE91100000000123456789", "DE00000000000000000000"), "ESt_2020", Flag.VALIDIERE),
    "ERIC_GLOBAL_PRUEF_FEHLER",
    { feldkennung: "E0102102", vordruckZeilennummer: "31", fehlerId: "ungueltigeIBAN" },
  );

  report(
    "Ungueltige Steuernummer im Vorsatz",
    eric.bearbeiteVorgang(
      xml.replace("<StNr>9181081508155</StNr>", "<StNr>9181081508156</StNr>"),
      "ESt_2020",
      Flag.VALIDIERE,
    ),
    "ERIC_GLOBAL_PRUEF_FEHLER",
  );

  report(
    "Mit PRUEFE_HINWEISE",
    eric.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE | Flag.PRUEFE_HINWEISE),
    "ERIC_GLOBAL_HINWEISE",
    { feldkennung: "E0107601", vordruckZeilennummer: "4", fehlerId: "101180001" },
  );

  report(
    "Invalid ESt1A namespace despite a plausibility hint",
    eric.bearbeiteVorgang(
      xml.replace("<ESt1A>", '<ESt1A xmlns="urn:invalid">'),
      "ESt_2020",
      Flag.VALIDIERE | Flag.PRUEFE_HINWEISE,
    ),
    "ERIC_IO_READER_SCHEMA_VALIDIERUNGSFEHLER",
  );

  report(
    "Kein gueltiges Schema",
    eric.bearbeiteVorgang("<kaputt/>", "ESt_2020", Flag.VALIDIERE),
    "ERIC_IO_READER_SCHEMA_VALIDIERUNGSFEHLER",
  );

  report(
    "Gesperrte Beispiel-Hersteller-ID 74931",
    eric.bearbeiteVorgang(roh, "ESt_2020", Flag.VALIDIERE),
    "ERIC_IO_TESTHERSTELLERID_GESPERRT",
  );
} finally {
  eric.close();
}

console.log(fehlgeschlagen === 0 ? "\nAlle Faelle wie erwartet." : `\n${fehlgeschlagen} Abweichung(en).`);
process.exit(fehlgeschlagen === 0 ? 0 : 1);
