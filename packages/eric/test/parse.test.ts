import { describe, expect, test } from "bun:test";
import { parseVorgangXml } from "../src/parse";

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
      vordruckZeilennummer: 12,
      fehlerId: "invalidValue",
      text: "Invalid value",
    });
    expect(result.hinweise).toHaveLength(1);
    expect(result.hinweise[0]).toMatchObject({ art: "hinweis", fehlerId: "checkValue", text: "Check value" });
  });
});
