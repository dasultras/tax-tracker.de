import { expect, test } from "bun:test";
import { EntrySchema } from "./entry";

const meta = { titel: "Fahrten zum Betrieb", herkunft: "nutzer", via: "web" } as const;
const wege = {
  staette_id: "s1",
  von: "2024-01-01",
  bis: "2024-12-31",
  tage: 200,
  km: 22,
  km_pkw: 20,
  km_sammel: 0,
  km_oepnv: 2,
};
const reise = { tage: 3, uebernachtung_cent: 12_000 };
const arbeitsmittel = { betrag_cent: 89_900, ust_pct: 19, beruflicher_anteil_pct: 100, ist_computer: true };

test("accepts n.wege when the km split adds up", () => {
  expect(EntrySchema.parse({ ...meta, kind: "n.wege", payload: wege }).payload).toEqual(wege);
});

test("rejects n.wege when the km split does not add up or von > bis", () => {
  const result = EntrySchema.safeParse({ ...meta, kind: "n.wege", payload: { ...wege, km_oepnv: 3 } });
  expect(result.error?.issues[0]?.path).toEqual(["payload", "km"]);
  const reversed = EntrySchema.safeParse({
    ...meta,
    kind: "n.wege",
    payload: { ...wege, von: "2024-06-01", bis: "2024-05-01" },
  });
  expect(reversed.error?.issues[0]?.path).toEqual(["payload", "bis"]);
});

test("requires datum and nutzungsdauer_jahre above GWG for non-computer n.arbeitsmittel", () => {
  expect(EntrySchema.safeParse({ ...meta, kind: "n.arbeitsmittel", payload: arbeitsmittel }).success).toBe(false);
  expect(
    EntrySchema.safeParse({ ...meta, kind: "n.arbeitsmittel", datum: "2024-03-15", payload: arbeitsmittel }).success,
  ).toBe(true);
  const desk = { betrag_cent: 130_000, ust_pct: 19 as const, beruflicher_anteil_pct: 100 as const };
  expect(EntrySchema.safeParse({ ...meta, kind: "n.arbeitsmittel", datum: "2024-01-15", payload: desk }).success).toBe(
    false,
  );
  expect(
    EntrySchema.safeParse({
      ...meta,
      kind: "n.arbeitsmittel",
      datum: "2024-01-15",
      payload: { ...desk, nutzungsdauer_jahre: 13 },
    }).success,
  ).toBe(true);
});

test.each([
  ["km_gefahren + fahrzeug", { ...reise, km_gefahren: 440, fahrzeug: "pkw" }, true],
  ["fahrtkosten_cent", { ...reise, fahrtkosten_cent: 4_990 }, true],
  ["firmenwagen without fare", { ...reise, firmenwagen: true }, true],
  ["firmenwagen with fahrtkosten_cent", { ...reise, firmenwagen: true, fahrtkosten_cent: 10_000 }, false],
  ["firmenwagen with km_gefahren", { ...reise, firmenwagen: true, km_gefahren: 100, fahrzeug: "pkw" }, false],
  ["both variants", { ...reise, km_gefahren: 440, fahrzeug: "pkw", fahrtkosten_cent: 4_990 }, false],
  ["neither variant", reise, false],
  ["km_gefahren without fahrzeug", { ...reise, km_gefahren: 440 }, false],
])("n.reise with %s → %p", (_, payload, valid) => {
  expect(EntrySchema.safeParse({ ...meta, kind: "n.reise", payload }).success).toBe(valid);
});

test.each([
  ["extra payload key", { kind: "n.homeoffice", payload: { tage: 100, extra: 1 } }],
  ["extra entry key", { kind: "n.homeoffice", payload: { tage: 100 }, extra: 1 }],
  ["negative cents", { kind: "n.berufsverband", payload: { betrag_cent: -1, gewerkschaft: true } }],
  ["fractional cents", { kind: "offen", payload: { betrag_cent: 1.5 } }],
  ["unknown sonstige art", { kind: "n.sonstige", payload: { betrag_cent: 1_600, art: "porto" } }],
  ["unknown kind", { kind: "kap.bescheinigung", payload: {} }],
  ["emoji in titel", { kind: "offen", payload: {}, titel: "Beleg 🧾" }],
])("rejects %s", (_, patch) => {
  expect(EntrySchema.safeParse({ ...meta, ...patch }).success).toBe(false);
});
