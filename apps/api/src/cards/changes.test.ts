import { expect, test } from "bun:test";
import { dayRanges, entryUpdate } from "./changes";

test("groups adjacent dates across weekends and leap days without filling gaps", () => {
  expect(dayRanges(["2024-03-04", "2024-03-01", "2024-02-29", "2024-03-03", "2024-02-28"])).toEqual([
    { ab: "2024-02-28", bis: "2024-03-01" },
    { ab: "2024-03-03", bis: "2024-03-04" },
  ]);
  expect(dayRanges([])).toEqual([]);
});

test("replaces only edited fields, keeping the complete redacted entry and version", () => {
  const saved = {
    id: "entry",
    updatedAt: "2025-03-02T00:00:00.000Z",
    titel: "Kurs [geschwärzt]",
    documentId: "doc",
    idempotencyKey: "import",
    herkunft: "beleg",
    datum: "2025-02-01",
  };
  for (const [kind, payload, changes] of [
    [
      "n.arbeitsmittel",
      { betrag_cent: 12345, ust_pct: 19, beruflicher_anteil_pct: 100, ist_computer: false, nutzungsdauer_jahre: 3 },
      { betrag_cent: 18900 },
    ],
    [
      "n.reise",
      { tage: 2, km_gefahren: 100, fahrzeug: "pkw", erstattung_cent: 304, reisenebenkosten_cent: 500 },
      { tage: 3 },
    ],
    [
      "kap.ohne_abzug",
      { quelle_label: "[geschwärzt]", ertraege_cent: 1000, inland: false, verlust_aktien_cent: 55 },
      { ertraege_cent: 2000 },
    ],
  ] as const) {
    expect(entryUpdate(2025, { ...saved, kind, payload }, changes)).toEqual({
      jahr: 2025,
      id: "entry",
      expected_updated_at: saved.updatedAt,
      titel: saved.titel,
      datum: saved.datum,
      kind,
      payload: { ...payload, ...changes },
      herkunft: "beleg",
      document_id: "doc",
      idempotency_key: "import",
    });
  }
});
