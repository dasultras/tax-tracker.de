import { describe, expect, test } from "bun:test";
import { parseFinanzamtLandNummern, parseFinanzaemter, parseVorgangXml } from "../src/parse";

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
