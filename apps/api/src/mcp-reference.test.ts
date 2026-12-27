import { expect, test } from "bun:test";
import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import { supportedTaxYearSchema } from "@tax-tracker/shared/steuer/jahreswerte";
import { getEntryGuidance, getJahreswerteNormen, REFERENCE_TOPICS, referenceText } from "./mcp-reference";

test.each([...supportedTaxYearSchema.values])(
  "entry references cover %i and examples pass the real payload schema",
  (jahr) => {
    const examples = [];
    const sources = getJahreswerteNormen(jahr);
    for (const { shape } of EntrySchema.options) {
      const kind = shape.kind.value;
      const guidance = getEntryGuidance(kind, jahr);
      expect(guidance.regeln.length).toBeGreaterThan(0);
      expect(guidance.rueckfragen.length).toBeGreaterThan(0);
      expect(guidance.nachweise.length).toBeGreaterThan(0);
      expect(guidance.normen.length).toBeGreaterThan(0);
      sources.push(...guidance.normen);
      if (guidance.beispielPayload) {
        expect(shape.payload.parse(guidance.beispielPayload)).toEqual(guidance.beispielPayload);
        examples.push(kind);
      }
    }
    expect(examples).toEqual(
      expect.arrayContaining(["n.arbeitsmittel", "n.reise", "kap.bescheinigung", "so.veraeusserung"]),
    );
    for (const source of sources) {
      expect(source.von).toBeLessThanOrEqual(jahr);
      expect(source.bis).toBeGreaterThanOrEqual(jahr);
      expect(new Date(source.geprueftAm).toISOString().slice(0, 10)).toBe(source.geprueftAm);
      expect(source.geprueftAm <= new Date().toISOString().slice(0, 10)).toBe(true);
      expect(new URL(source.url).protocol).toBe("https:");
    }
  },
);

test.each([
  ["so.veraeusserung", 2023, "600 €", "1.000 €"],
  ["so.veraeusserung", 2024, "1.000 €", "600 €"],
  ["n.wege", 2026, "38 Cent/km ab dem ersten", "30 Cent/km"],
  ["n.berufsverband", 2026, "neben dem Arbeitnehmer-Pauschbetrag", "ersetzen"],
  ["sa.spende", 2025, "1.650 €", "3.300 €"],
  ["sa.spende", 2026, "3.300 €", "1.650 €"],
  ["n.homeoffice", 2022, "120 Tage", "210 Tage"],
  ["n.homeoffice", 2025, "210 Tage", "120 Tage"],
  ["kap.bescheinigung", 2022, "801 €", "1.000 €"],
  ["kap.bescheinigung", 2023, "1.000 €", "801 €"],
] as const)("%s returns only the rates for %i", (kind, jahr, expected, excluded) => {
  const { regeln } = getEntryGuidance(kind, jahr);
  expect(regeln.join(" ")).toContain(expected);
  expect(regeln.join(" ")).not.toContain(excluded);
});

test("the 2026 wage certificate links to the official form", () => {
  expect(getEntryGuidance("lstb", 2026).normen.some(({ url }) => url.endsWith("lstbesch-2026.html"))).toBe(true);
});

test("the historical home office rule has its own source", () => {
  const old = getEntryGuidance("n.homeoffice", 2022);
  const current = getEntryGuidance("n.homeoffice", 2023);
  expect(old.normen.some(({ norm }) => norm.includes("6b"))).toBe(true);
  expect(old.normen.some(({ norm }) => norm.includes("6c"))).toBe(false);
  expect(current.normen.some(({ norm }) => norm.includes("6b"))).toBe(false);
  expect(current.normen.some(({ norm }) => norm.includes("6c"))).toBe(true);
  expect(current.regeln.join(" ")).toContain("nur eine Tagesart");
  expect(old.regeln.join(" ")).not.toContain("nur eine Tagesart");
});

test.each(REFERENCE_TOPICS)("resource %s includes dated primary sources", (topic) => {
  const text = referenceText(topic);
  expect(text).toContain("](https://");
  expect(text).toMatch(/geprüft am \d{4}-\d{2}-\d{2}/);
  expect(text).toContain("§ 2 StBerG");
});
