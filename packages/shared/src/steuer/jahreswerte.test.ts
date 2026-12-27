import { expect, test } from "bun:test";
import { arbeitsmittelGwg, DATENART, JAHRESWERTE, supportedTaxYearSchema } from "./jahreswerte";

test.each([2022, 2023, 2024, 2025, 2026] as const)("supports %i", (jahr) => {
  expect(supportedTaxYearSchema.parse(jahr)).toBe(jahr);
  expect(DATENART[jahr]).toBe(`ESt_${jahr}`);
  expect(JAHRESWERTE[jahr].gwg_netto_cent).toBe(80_000);
});

test.each([2021, 2027, "2024", 2024.5])("blocks %p", (jahr) => {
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

test("applies the 2026 rates and moves the Saturday filing deadline to Monday", () => {
  expect(JAHRESWERTE[2026]).toEqual({
    ...JAHRESWERTE[2025],
    grundfreibetrag_cent: 1_234_800,
    pflicht_lohngrenze_cent: 1_361_400,
    altersvorsorge_hoechstbetrag_cent: 3_082_600,
    entfernung_bis_20_km_cent: 38,
    frist_pflicht: "2027-08-02",
    frist_antrag: "2030-12-31",
  });
});

test("checks the GWG limit on the net price", () => {
  expect(arbeitsmittelGwg(2025, "2025-03-01", { betrag_cent: 95_200, ust_pct: 19 })).toEqual({
    nettoCent: 80_000,
    grenzeCent: 80_000,
    sofort: true,
  });
  expect(arbeitsmittelGwg(2025, undefined, { betrag_cent: 95_201, ust_pct: 19 }).sofort).toBe(false);
  expect(arbeitsmittelGwg(2025, "2025-03-01", { betrag_cent: 200_000, ust_pct: 19, ist_computer: true }).sofort).toBe(
    true,
  );
});
