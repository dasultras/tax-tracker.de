import { expect, test } from "bun:test";
import { DATENART, JAHRESWERTE, supportedTaxYearSchema } from "./jahreswerte";

test.each([2022, 2023, 2024, 2025] as const)("supports %i", (jahr) => {
  expect(supportedTaxYearSchema.parse(jahr)).toBe(jahr);
  expect(DATENART[jahr]).toBe(`ESt_${jahr}`);
  expect(JAHRESWERTE[jahr].gwg_netto_cent).toBe(80_000);
});

test.each([2021, 2026, "2024", 2024.5])("blocks %p", (jahr) => {
  expect(supportedTaxYearSchema.safeParse(jahr).success).toBe(false);
});

test("tracks the legal changes between 2022 and 2025", () => {
  expect(JAHRESWERTE[2022]).toMatchObject({
    an_pauschbetrag_cent: 120_000,
    homeoffice_tag_cent: 500,
    homeoffice_max_tage: 120,
    sparer_pauschbetrag_cent: 80_100,
    altersvorsorge_pct: 94,
  });
  expect(JAHRESWERTE[2023].freigrenze_23_cent).toBe(60_000);
  expect(JAHRESWERTE[2024].freigrenze_23_cent).toBe(100_000);
  expect(JAHRESWERTE[2025].grundfreibetrag_cent).toBe(1_209_600);
});
