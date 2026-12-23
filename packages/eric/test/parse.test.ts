import { describe, expect, test } from "bun:test";
import {
  decodeXmlBytes,
  parseBelegAbholung,
  parseBelegAnfrage,
  parseReturncodes,
  parseFinanzamtLandNummern,
  parseFinanzaemter,
  parseVorgangXml,
  parseZertifikatEigenschaften,
} from "../src/parse";

test("parses Finanzamt land numbers and decodes XML names", () => {
  expect(
    parseFinanzamtLandNummern(`
    <EricHoleFinanzamtLandNummern xmlns="http://www.elster.de/EricXML/1.0/EricHoleFinanzamtLandNummern">
      <FinanzamtLand><FinanzamtLandNummer>51</FinanzamtLandNummer><Name>Nordrhein-Westfalen (51)</Name></FinanzamtLand>
      <FinanzamtLand><FinanzamtLandNummer>92</FinanzamtLandNummer><Name>Bayern &amp; Umgebung</Name></FinanzamtLand>
    </EricHoleFinanzamtLandNummern>`),
  ).toEqual([
    { landNr: "51", name: "Nordrhein-Westfalen (51)" },
    { landNr: "92", name: "Bayern & Umgebung" },
  ]);
});

test("parses Finanzamt offices and skips incomplete entries", () => {
  expect(
    parseFinanzaemter(`
    <EricHoleFinanzaemter xmlns="http://www.elster.de/EricXML/1.0/EricHoleFinanzaemter">
      <Finanzamt><BuFaNummer>5103</BuFaNummer><Name>Finanzamt D&#252;sseldorf-Altstadt</Name></Finanzamt>
      <Finanzamt><BuFaNummer>5104</BuFaNummer></Finanzamt>
    </EricHoleFinanzaemter>`),
  ).toEqual([{ bufaNr: "5103", name: "Finanzamt Düsseldorf-Altstadt" }]);
  expect(parseFinanzaemter("")).toEqual([]);
});

describe("ERiC response parser", () => {
  test("handles empty responses", () => {
    expect(parseVorgangXml("")).toEqual({ erfolg: false, fehler: [], hinweise: [] });
  });

  test("recognizes successful validation", () => {
    expect(parseVorgangXml("<Ergebnis><Erfolg/></Ergebnis>")).toEqual({
      erfolg: true,
      fehler: [],
      hinweise: [],
    });
  });

  test("extracts field identifiers and separates errors from hints", () => {
    const result = parseVorgangXml(`
      <Ergebnis>
        <FehlerRegelpruefung>
          <Feldidentifikator>/ESt1A[1]/Allg[1]/E0100401[1]</Feldidentifikator>
          <VordruckZeilennummer>12</VordruckZeilennummer>
          <FachlicheFehlerId>invalidValue</FachlicheFehlerId>
          <Text>Invalid\n value</Text>
        </FehlerRegelpruefung>
        <Hinweis><FachlicheHinweisId>checkValue</FachlicheHinweisId><Text>Check value</Text></Hinweis>
      </Ergebnis>
    `);

    expect(result.erfolg).toBe(false);
    expect(result.fehler).toHaveLength(1);
    expect(result.fehler[0]).toMatchObject({
      art: "fehler",
      feldkennung: "E0100401",
      vordruckZeilennummer: "12",
      fehlerId: "invalidValue",
      text: "Invalid value",
    });
    expect(result.hinweise).toHaveLength(1);
    expect(result.hinweise[0]).toMatchObject({ art: "hinweis", fehlerId: "checkValue", text: "Check value" });
  });

  test.each([
    ["&lt;&gt;&amp;&quot;&apos;", "<>&\"'"],
    ["&#65; &#x42; &#128512; &#x1F642;", "A B 😀 🙂"],
    ["&amp;lt; &amp;#65;", "&lt; &#65;"],
    ["&#0; &#xD800; &#1114112;", "&#0; &#xD800; &#1114112;"],
  ])("decodes XML text once: %s", (encoded, decoded) => {
    const result = parseVorgangXml(`
      <Ergebnis><FehlerRegelpruefung><Text>${encoded}</Text></FehlerRegelpruefung></Ergebnis>
    `);

    expect(result.fehler[0]?.text).toBe(decoded);
  });

  test("decodes character references in field metadata", () => {
    const result = parseVorgangXml(`
      <Ergebnis><Hinweis>
        <Nutzdatenticket>A&amp;B</Nutzdatenticket>
        <Feldidentifikator>/ESt1A[1]/E010040&#49;[1]</Feldidentifikator>
        <VordruckZeilennummer>&#49;&#50;</VordruckZeilennummer>
        <Text>Check value</Text>
      </Hinweis></Ergebnis>
    `);

    expect(result.hinweise[0]).toMatchObject({
      nutzdatenticket: "A&B",
      feldkennung: "E0100401",
      vordruckZeilennummer: "12",
    });
  });

  test("preserves alphanumeric line numbers and extracts telenummer", () => {
    const lineResult = parseVorgangXml(`
      <Ergebnis><FehlerRegelpruefung>
        <Feldidentifikator>/KAP[1]/E1902602[1]</Feldidentifikator>
        <VordruckZeilennummer>26a</VordruckZeilennummer>
        <Text>Check</Text>
      </FehlerRegelpruefung></Ergebnis>
    `);
    expect(lineResult.fehler[0]?.vordruckZeilennummer).toBe("26a");

    const okResult = parseVorgangXml("<Ergebnis><Erfolg><Telenummer>AB1</Telenummer></Erfolg></Ergebnis>");
    expect(okResult).toEqual({ erfolg: true, telenummer: "AB1", fehler: [], hinweise: [] });
  });
});

const certificate = ({
  tokenTyp = "Software",
  registrierertyp = "Person",
  testzertifikat = "true",
  signatureUntil = "20290101120000Z",
  encryptionUntil = "20280615080000Z",
} = {}) => `
  <EricHoleZertifikatEigenschaften xmlns="http://www.elster.de/EricXML/1.0/EricHoleZertifikatEigenschaften">
    <Signaturzertifikateigenschaften>
      <GueltigVon>20240101000000Z</GueltigVon>
      <GueltigBis>${signatureUntil}</GueltigBis>
      <Subjekt>CN=Alex Muster,O=Secret GmbH</Subjekt>
    </Signaturzertifikateigenschaften>
    <Verschluesselungszertifikateigenschaften>
      <GueltigVon>20240101000000Z</GueltigVon>
      <GueltigBis>${encryptionUntil}</GueltigBis>
      <Subjekt>CN=Alex Muster</Subjekt>
    </Verschluesselungszertifikateigenschaften>
    <TokenTyp>${tokenTyp}</TokenTyp>
    <Registrierertyp>${registrierertyp}</Registrierertyp>
    <Testzertifikat>${testzertifikat}</Testzertifikat>
  </EricHoleZertifikatEigenschaften>`;

describe("certificate properties parser", () => {
  test("extracts token type, registrant type, test flag and the earliest expiry", () => {
    expect(parseZertifikatEigenschaften(certificate())).toEqual({
      tokenTyp: "Software",
      registrierertyp: "Person",
      test: true,
      validUntil: "20280615080000Z",
    });
    expect(parseZertifikatEigenschaften(certificate({ signatureUntil: "20270101000000Z" })).validUntil).toBe(
      "20270101000000Z",
    );
  });

  test("never returns the certificate subject", () => {
    const parsed = parseZertifikatEigenschaften(certificate());
    expect(JSON.stringify(parsed)).not.toMatch(/Muster|Secret|CN=/);
  });

  test("treats anything but an explicit true as a production certificate", () => {
    expect(parseZertifikatEigenschaften(certificate({ testzertifikat: "false" })).test).toBe(false);
    expect(parseZertifikatEigenschaften(certificate({ testzertifikat: "TRUE" })).test).toBe(false);
    expect(parseZertifikatEigenschaften("<EricHoleZertifikatEigenschaften/>").test).toBe(false);
  });

  test.each([
    ["2029-01-01", "20280615080000Z"],
    ["290101120000Z", "20280615080000Z"],
    ["20290101120000Z", ""],
  ])("omits the expiry when any block has a malformed date (%s, %s)", (signatureUntil, encryptionUntil) => {
    expect(parseZertifikatEigenschaften(certificate({ signatureUntil, encryptionUntil }))).not.toHaveProperty(
      "validUntil",
    );
  });

  test("handles empty responses", () => {
    expect(parseZertifikatEigenschaften("")).toEqual({ test: false });
  });
});

const belegAnswer = (...bloecke: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><Elster xmlns="http://www.elster.de/elsterxml/schema/v11">` +
  `<TransferHeader version="11"><DatenArt>ElsterVaStDaten</DatenArt></TransferHeader><DatenTeil>` +
  bloecke
    .map(
      (inhalt, index) =>
        `<Nutzdatenblock><NutzdatenHeader version="11"><NutzdatenTicket>${index + 1}</NutzdatenTicket></NutzdatenHeader>` +
        `<Nutzdaten><Datenabholung xmlns="http://finkonsens.de/elster/elsterdatenabholung/v3" version="32">${inhalt}` +
        "</Datenabholung></Nutzdaten></Nutzdatenblock>",
    )
    .join("") +
  "</DatenTeil></Elster>";

describe("Belegabruf responses", () => {
  test("lists the available receipts", () => {
    expect(
      parseBelegAnfrage(
        belegAnswer(
          `<Anfrage idnr="86095742719" veranlagungsjahr="2025">` +
            `<Id id="vb30" groesse="1500" belegart="VaSt_LStB" hashwert="680f" schemaversion="202501"/>` +
            `<Id id="vb31" groesse="900" belegart="VaSt_Pers2" hashwert="771a" schemaversion="1"/></Anfrage>`,
        ),
      ),
    ).toEqual([
      { id: "vb30", belegart: "VaSt_LStB", hashwert: "680f" },
      { id: "vb31", belegart: "VaSt_Pers2", hashwert: "771a" },
    ]);
    expect(parseBelegAnfrage(belegAnswer(`<Anfrage idnr="86095742719" veranlagungsjahr="2025"/>`))).toEqual([]);
  });

  test("returns the encrypted package per receipt and keeps receipts without one visible", () => {
    expect(
      parseBelegAbholung(
        belegAnswer(
          `<Abholung id="vb30" idnr="86095742719" veranlagungsjahr="2025"><Datenpaket>MIAG\n   CSqG </Datenpaket></Abholung>`,
          `<Abholung id="vb31" idnr="86095742719" veranlagungsjahr="2025"/>`,
        ),
      ),
    ).toEqual([{ id: "vb30", datenpaket: "MIAGCSqG" }, { id: "vb31" }]);
  });
});

const rc = (code: string) => `<RC><Rueckgabe><Code>${code}</Code><Text>privat</Text></Rueckgabe></RC>`;

describe("parseReturncodes", () => {
  test("collects the failures of both header levels in the documented nine-digit form", () => {
    expect(
      parseReturncodes(
        `<Elster><TransferHeader>${rc("81005223")}</TransferHeader><DatenTeil>` +
          `<Nutzdatenblock><NutzdatenHeader>${rc("0")}</NutzdatenHeader></Nutzdatenblock>` +
          `<Nutzdatenblock><NutzdatenHeader>${rc("371015220")}</NutzdatenHeader></Nutzdatenblock>` +
          `<Nutzdatenblock><NutzdatenHeader>${rc("privat")}</NutzdatenHeader></Nutzdatenblock></DatenTeil></Elster>`,
      ),
    ).toEqual(["081005223", "371015220"]);
  });

  test("handles a missing server answer", () => {
    expect(parseReturncodes("")).toEqual([]);
  });
});

const umlautXml = (encoding: string) => `<?xml version="1.0" encoding="${encoding}"?><Name>Müller €</Name>`;

describe("decodeXmlBytes", () => {
  test("follows the encoding of the XML declaration", () => {
    const latin9 = Uint8Array.from(umlautXml("ISO-8859-15"), (char) => (char === "€" ? 0xa4 : char.charCodeAt(0)));
    expect(decodeXmlBytes(latin9)).toBe(umlautXml("ISO-8859-15"));
    expect(decodeXmlBytes(new TextEncoder().encode(umlautXml("UTF-8")))).toBe(umlautXml("UTF-8"));
  });

  test("defaults to UTF-8 and rejects bytes that do not fit", () => {
    expect(decodeXmlBytes(new TextEncoder().encode("<Name>ü</Name>"))).toBe("<Name>ü</Name>");
    expect(() => decodeXmlBytes(Uint8Array.of(0x3c, 0xfc, 0x3e))).toThrow(TypeError);
    expect(() => decodeXmlBytes(new TextEncoder().encode(umlautXml("UTF-16")))).toThrow("Unsupported XML encoding");
  });
});
