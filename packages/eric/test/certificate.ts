import assert from "node:assert/strict";
import { Eric, EricError } from "../src/index";

using eric = new Eric();

assert.throws(() => eric.inspectCertificate(new Uint8Array(), "123456"), TypeError);
assert.throws(() => eric.inspectCertificate(new Uint8Array([1]), "12\n456"), TypeError);
assert.throws(() => eric.inspectCertificate(new Uint8Array([1]), "pinü"), TypeError);

const garbage = new TextEncoder().encode("not a PKCS#12 container");
for (const call of [
  () => eric.inspectCertificate(garbage, "123456"),
  () => eric.bearbeiteVorgang("<Elster/>", "ESt_2025", 0, { crypto: { pfx: garbage, pin: "123456" } }),
]) {
  assert.throws(call, (error: unknown) => {
    assert.ok(error instanceof EricError);
    assert.equal(error.fn, "EricZertifikatOeffnenAusBytes");
    assert.equal(Math.floor(error.code / 1000), 610201, `${error.message} is not an ERIC_CRYPT code`);
    assert.doesNotMatch(error.message, /123456/);
    console.log(`Invalid PKCS#12 bytes -> ${error.message}`);
    return true;
  });
}

const answer =
  `<?xml version="1.0" encoding="UTF-8"?>\r\n<Elster xmlns="http://www.elster.de/elsterxml/schema/v11">\r\n` +
  `<TransferHeader version="11"><Verfahren>ElsterErklaerung</Verfahren><DatenArt>ESt</DatenArt>` +
  `<Vorgang>send-Auth</Vorgang><TransferTicket>et1a2b3c4d5e6f</TransferTicket><Testmerker>700000004</Testmerker>` +
  `<Empfaenger id="L"><Ziel>CS</Ziel></Empfaenger><HerstellerID>99999</HerstellerID>` +
  `<DatenLieferant>Tax Tracker</DatenLieferant><Datei><Verschluesselung>CMSEncryptedData</Verschluesselung>` +
  `<Kompression>GZIP</Kompression><TransportSchluessel/></Datei>` +
  `<RC><Rueckgabe><Code>601015001</Code><Text>Hersteller-ID unbekannt</Text></Rueckgabe></RC>` +
  `<VersionClient>1.0</VersionClient></TransferHeader></Elster>`;
const meldungen = eric.getErrormessagesFromXMLAnswer(answer);
console.log("Server answer ->", meldungen);
assert.equal(meldungen.code, 0);
assert.equal(meldungen.transferticket, "et1a2b3c4d5e6f");
assert.equal(meldungen.returncodeTH, "601015001");
assert.equal(meldungen.fehlertextTH, "Hersteller-ID unbekannt");

const { ERIC_TEST_PFX, ERIC_TEST_PIN } = process.env;
if (ERIC_TEST_PFX && ERIC_TEST_PIN) {
  const pfx = new Uint8Array(await Bun.file(ERIC_TEST_PFX).arrayBuffer());
  try {
    const properties = eric.inspectCertificate(pfx, ERIC_TEST_PIN);
    console.log("Test certificate ->", properties);
    assert.ok(properties.tokenTyp, "missing TokenTyp");
    assert.ok(properties.registrierertyp, "missing Registrierertyp");
    assert.match(properties.validUntil ?? "", /^\d{14}Z$/);
    assert.throws(
      () => eric.inspectCertificate(pfx, `${ERIC_TEST_PIN}x`),
      (error: unknown) => {
        assert.ok(error instanceof EricError);
        console.log(`Wrong PIN -> ${error.message}`);
        return true;
      },
    );
  } finally {
    pfx.fill(0);
  }
}
console.log("Native certificate and server answer bindings passed.");
