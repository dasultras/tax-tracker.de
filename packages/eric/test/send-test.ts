/**
 * Opt-in live submission of a minimal ESt 2025 to the ELSTER test server (Testmerker 700000004).
 * Needs an own Hersteller-ID and a test certificate:
 * ERIC_HERSTELLER_ID=12345 ERIC_TEST_PFX=/path/test-softidnr-pse.pfx ERIC_TEST_PIN=... bun run test/send-test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { berechne } from "../../shared/src/steuer/berechne";
import { buildEst } from "../../shared/src/steuer/build-est";
import { DATENART } from "../../shared/src/steuer/jahreswerte";
import { ERIC, Eric, Flag } from "../src/index";

const { ERIC_HERSTELLER_ID, ERIC_TEST_PFX, ERIC_TEST_PIN } = process.env;
if (!ERIC_HERSTELLER_ID || !ERIC_TEST_PFX || !ERIC_TEST_PIN) {
  console.log("Skipped: set ERIC_HERSTELLER_ID, ERIC_TEST_PFX and ERIC_TEST_PIN to send a test submission.");
  process.exit(0);
}

using eric = new Eric();
const bufa = eric.testFinanzaemter().match(/<BuFaNummer>(\d{4})<\/BuFaNummer>/)?.[1];
assert.ok(bufa, "ERiC lists no test Finanzamt");

const jahr = 2025;
const { eingaben, fehler } = berechne(
  jahr,
  {
    person: { idnr: "86095742719", name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-21" },
    adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
    bufa,
    bank: { keine: true },
    religion: [{ ab: "1990-01-01", code: "11" }],
    staetten: [],
  },
  {
    angaben: {
      beruf: "Entwicklung",
      antraege: {},
      elstam_freibetrag: false,
      ergaenzend: "keine",
      belege_nachgereicht: false,
      kap: { guenstiger: false, ueberpruefung: false },
      verlust: {
        vortrag_festgestellt: false,
        verzicht_ruecktrag_gesamt: false,
        verzicht_ruecktrag_so22: false,
        verzicht_ruecktrag_so23: false,
      },
    },
  },
  [
    {
      id: "wages",
      kind: "lstb",
      titel: "Arbeitgeber",
      herkunft: "nutzer",
      via: "test",
      payload: {
        arbeitgeber_label: "Arbeitgeber",
        steuerklasse: 1,
        brutto_cent: 3_000_000,
        lohnsteuer_cent: 400_000,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 279_000,
        rv_ag_cent: 279_000,
        kv_an_cent: 240_000,
        pv_an_cent: 45_000,
        av_an_cent: 36_000,
      },
    },
  ],
  [],
  { fahrten: {}, strecken: [], homeofficeTage: 0 },
);
assert.deepEqual(fehler, []);
const ticket = randomUUID().replaceAll("-", "");
const { xml } = buildEst(jahr, eingaben, ticket, "sende_test", ERIC_HERSTELLER_ID);

const pfx = new Uint8Array(await Bun.file(ERIC_TEST_PFX).arrayBuffer());
try {
  const result = eric.bearbeiteVorgang(
    xml,
    DATENART[jahr],
    // UPSTREAM: ERiC rejects PRUEFE_HINWEISE with SENDE (ERIC_GLOBAL_UNGUELTIGE_FLAG_KOMBINATION).
    Flag.VALIDIERE | Flag.SENDE | Flag.DRUCKE,
    { druck: { vorschau: false }, crypto: { pfx, pin: ERIC_TEST_PIN } },
  );
  const antwort = result.serverantwort ? eric.getErrormessagesFromXMLAnswer(result.serverantwort) : undefined;
  console.log({
    code: result.codeName,
    telenummer: result.telenummer,
    fehler: result.fehler.map(({ fehlerId, feldkennung }) => ({ fehlerId, feldkennung })),
    hinweise: result.hinweise.length,
    transferticket: antwort?.transferticket,
    returncodeTH: antwort?.returncodeTH,
    fehlertextTH: antwort?.fehlertextTH,
    protokollPdfBytes: result.pdf?.length,
  });
  assert.ok(
    result.code === ERIC.ERIC_OK || result.code === ERIC.ERIC_GLOBAL_HINWEISE,
    `Test submission failed: ${result.codeName}`,
  );
  assert.equal(Buffer.from(result.pdf?.subarray(0, 5) ?? []).toString(), "%PDF-");
} finally {
  pfx.fill(0);
}
