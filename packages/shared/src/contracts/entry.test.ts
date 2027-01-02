import { expect, test } from "bun:test";
import { z } from "zod";
import { DocumentUploadResponseSchema } from "./document";
import { EntrySchema } from "./entry";
import { cleanMcpJsonSchema, entryPayloadSchema, mcpAddEntryInput, mcpUpdateYearAngabenInput } from "./mcp";

const meta = { titel: "Fahrten zum Betrieb", herkunft: "nutzer", via: "web" } as const;
const wege = {
  staette_id: "s1",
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

test("rejects n.wege when the km split does not add up or days come from the entry", () => {
  const result = EntrySchema.safeParse({ ...meta, kind: "n.wege", payload: { ...wege, km_oepnv: 3 } });
  expect(result.error?.issues[0]?.path).toEqual(["payload", "km"]);
  expect(EntrySchema.safeParse({ ...meta, kind: "n.wege", payload: { ...wege, tage: 200 } }).success).toBe(false);
  expect(EntrySchema.safeParse({ ...meta, kind: "n.homeoffice", payload: { tage: 20 } }).success).toBe(false);
});

test("defaults the work share to 100 and only accepts whole percentages from 1 to 100", () => {
  const item = { ...meta, kind: "n.arbeitsmittel", datum: "2024-03-15" };
  const payload = { betrag_cent: 95_200, ust_pct: 19 };
  expect(EntrySchema.parse({ ...item, payload }).payload).toMatchObject({ beruflicher_anteil_pct: 100 });
  for (const beruflicher_anteil_pct of [1, 50, 100]) {
    const input = { ...payload, beruflicher_anteil_pct };
    expect(EntrySchema.parse({ ...item, payload: input }).payload).toEqual(input);
  }
  for (const beruflicher_anteil_pct of [0, 101, 50.5]) {
    const result = EntrySchema.safeParse({ ...item, payload: { ...payload, beruflicher_anteil_pct } });
    expect(result.error?.issues[0]?.path).toEqual(["payload", "beruflicher_anteil_pct"]);
  }
});

test("requires datum and nutzungsdauer_jahre above GWG for non-computer n.arbeitsmittel", () => {
  expect(EntrySchema.safeParse({ ...meta, kind: "n.arbeitsmittel", payload: arbeitsmittel }).success).toBe(false);
  expect(
    EntrySchema.safeParse({ ...meta, kind: "n.arbeitsmittel", datum: "2024-03-15", payload: arbeitsmittel }).success,
  ).toBe(true);
  const desk = { betrag_cent: 130_000, ust_pct: 19 as const, beruflicher_anteil_pct: 50 };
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

test("publishes all travel variants as fields on one MCP object", () => {
  expect(entryPayloadSchema("n.reise").payloadSchema).toMatchObject({
    required: ["tage"],
    properties: {
      tage: { type: "integer", maximum: 366 },
      firmenwagen: { type: "boolean" },
      km_gefahren: { type: "integer", exclusiveMinimum: 0 },
      fahrzeug: { enum: ["pkw", "sonst_motor"] },
      fahrtkosten_cent: { type: "integer", minimum: 0 },
      uebernachtung_cent: { type: "integer" },
      reisenebenkosten_cent: { type: "integer" },
      erstattung_cent: { type: "integer" },
    },
  });
});

test.each([
  ["extra payload key", { kind: "n.homeoffice", payload: { tage: 100, extra: 1 } }],
  ["extra entry key", { kind: "n.homeoffice", payload: { tage: 100 }, extra: 1 }],
  ["negative cents", { kind: "n.berufsverband", payload: { betrag_cent: -1, gewerkschaft: true } }],
  ["fractional cents", { kind: "offen", payload: { betrag_cent: 1.5 } }],
  ["unknown sonstige art", { kind: "n.sonstige", payload: { betrag_cent: 1_600, art: "porto" } }],
  ["unknown kind", { kind: "sa.spende", payload: {} }],
  ["unknown leistung art", { kind: "so.leistung", payload: { betrag_cent: 100, art: "mining" } }],
  ["emoji in titel", { kind: "offen", payload: {}, titel: "Beleg 🧾" }],
])("rejects %s", (_, patch) => {
  expect(EntrySchema.safeParse({ ...meta, ...patch }).success).toBe(false);
});

const sale = {
  asset: "BTC",
  plattform: "Binance",
  angeschafft_am: "2024-03-10",
  veraeussert_am: "2025-03-10",
  erloes_cent: 100_000,
  anschaffung_cent: 50_000,
  wk_cent: 0,
};

test.each([
  ["same date one year later (§ 188 Abs. 2 BGB)", "2024-03-10", "2025-03-10", null],
  ["the day after the year ends", "2024-03-10", "2025-03-11", "angeschafft_am"],
  ["Feb 29 ending on Feb 28 (§ 188 Abs. 3 BGB)", "2024-02-29", "2025-02-28", null],
  ["Feb 29 sold on Mar 1", "2024-02-29", "2025-03-01", "angeschafft_am"],
  ["Mar 1 through a leap day", "2023-03-01", "2024-03-01", null],
  ["Mar 1 sold on Mar 2 of the leap year", "2023-03-01", "2024-03-02", "angeschafft_am"],
  ["Feb 28 sold on the following leap day", "2023-02-28", "2024-02-29", "angeschafft_am"],
  ["sale before purchase", "2025-03-10", "2025-03-09", "veraeussert_am"],
])("so.veraeusserung holding period: %s", (_, angeschafft_am, veraeussert_am, invalidField) => {
  const result = EntrySchema.safeParse({
    ...meta,
    kind: "so.veraeusserung",
    payload: { ...sale, angeschafft_am, veraeussert_am },
  });
  expect(result.error?.issues.map(({ path }) => path.at(-1)) ?? []).toEqual(invalidField ? [invalidField] : []);
});

test("keeps contained share gains within the declared capital income", () => {
  const certificate = {
    institut_label: "Trade Republic",
    ertraege_cent: 0,
    aktien_gewinn_cent: 0,
    verlustbescheinigung_aktien_cent: 50_000,
    verlustbescheinigung_sonst_cent: 0,
    sparer_pb_cent: 0,
    kapest_cent: 0,
    soli_cent: 0,
    kist_cent: 0,
  };
  expect(EntrySchema.safeParse({ ...meta, kind: "kap.bescheinigung", payload: certificate }).success).toBe(true);
  expect(
    EntrySchema.safeParse({ ...meta, kind: "kap.bescheinigung", payload: { ...certificate, aktien_gewinn_cent: 1 } })
      .error?.issues[0]?.path,
  ).toEqual(["payload", "aktien_gewinn_cent"]);
  const foreign = { quelle_label: "Revolut", inland: false, ertraege_cent: 1_000, aktien_gewinn_cent: 1_001 };
  expect(EntrySchema.safeParse({ ...meta, kind: "kap.ohne_abzug", payload: foreign }).error?.issues[0]?.path).toEqual([
    "payload",
    "aktien_gewinn_cent",
  ]);
  expect(
    EntrySchema.safeParse({
      ...meta,
      kind: "kap.ohne_abzug",
      payload: { quelle_label: "IBKR", inland: false, ertraege_cent: 1_000, ausl_st_offen_cent: -1 },
    }).success,
  ).toBe(true);
});

test.each([
  ["Ethereum address", "0x71C7656EC7ab88b098defB751B7401B5f6d8976F"],
  ["Bitcoin bech32 address", "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"],
  ["Bitcoin legacy address", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"],
  ["IBAN in label", "Bank DE91 1000 0000 0123 4567 89"],
])("rejects identifier in platform and institution labels: %s", (_, identifier) => {
  expect(
    EntrySchema.safeParse({ ...meta, kind: "so.veraeusserung", payload: { ...sale, plattform: identifier } }).error
      ?.issues[0]?.path,
  ).toEqual(["payload", "plattform"]);
  expect(
    EntrySchema.safeParse({
      ...meta,
      kind: "kap.ohne_abzug",
      payload: { quelle_label: identifier, inland: false, ertraege_cent: 100 },
    }).error?.issues[0]?.path,
  ).toEqual(["payload", "quelle_label"]);
});

test.each([
  ["sa.kirchensteuer", { betrag_cent: 2500, richtung: "erstattet" }],
  ["sa.spende", { betrag_cent: 4000, empfaenger_art: "partei" }],
  ["vor.kv_meldung", { kv_basis_cent: 3000, pv_cent: 2000, ohne_krankengeld_cent: 3000 }],
  ["vor.versicherung", { betrag_cent: 5000, art: "bu" }],
  ["est1a.lohnersatz", { betrag_cent: 45000, ausland: false }],
] as const)("validates %s and exposes it in both derived contracts", (kind, payload) => {
  expect(EntrySchema.parse({ ...meta, kind, payload }).payload).toEqual(payload);
  expect(EntrySchema.safeParse({ ...meta, kind, payload: { ...payload, unknown: 100 } }).success).toBe(false);
  const linked = { id: "entry", taxYearId: "year", jahr: 2025, kind, titel: "Muster", datum: null };
  expect(DocumentUploadResponseSchema.shape.linkedEntries.element.safeParse(linked).success).toBe(true);
  expect(mcpAddEntryInput.shape.kind.safeParse(kind).success).toBe(true);
  expect(mcpAddEntryInput.shape.payload.meta()?.anyOf).toBeUndefined();
  const single = entryPayloadSchema(kind);
  expect(single.datumRequired).toBe(false);
  expect(single.payloadSchema).toMatchObject({ type: "object", additionalProperties: false });
});

test("cleans ISO-8859-15, date regexes and safe-integer bounds from MCP JSON schemas", () => {
  const cleanedAngaben = JSON.stringify(cleanMcpJsonSchema(z.toJSONSchema(mcpUpdateYearAngabenInput, { io: "input" })));
  expect(cleanedAngaben).not.toContain("9007199254740991");
  expect(cleanedAngaben).not.toContain("\\x20-\\x7E");

  for (const option of EntrySchema.options) {
    const kind = option.shape.kind.value;
    const { datumRequired, payloadSchema } = entryPayloadSchema(kind);
    expect(datumRequired).toBe(kind === "n.arbeitsmittel");
    expect(payloadSchema).toMatchObject({ type: "object", additionalProperties: false });
    expect(payloadSchema).not.toHaveProperty("anyOf");
    const serialized = JSON.stringify(payloadSchema);
    expect(serialized).not.toContain("9007199254740991");
    expect(serialized).not.toContain("\\x20-\\x7E");
    expect(serialized).not.toContain("$schema");
  }
});

test("rejects a non-integral amount and Krankengeld splits above the contribution or refund", () => {
  expect(
    EntrySchema.safeParse({
      ...meta,
      kind: "sa.spende",
      payload: { betrag_cent: 10.1, empfaenger_art: "gemeinnuetzig" },
    }).success,
  ).toBe(false);
  expect(
    EntrySchema.safeParse({
      ...meta,
      kind: "vor.kv_meldung",
      payload: { kv_basis_cent: 3000, pv_cent: 1000, ohne_krankengeld_cent: 3001 },
    }).error?.issues[0]?.path,
  ).toEqual(["payload", "ohne_krankengeld_cent"]);
  expect(
    EntrySchema.safeParse({
      ...meta,
      kind: "vor.kv_meldung",
      payload: { kv_basis_cent: 3000, pv_cent: 1000, erstattet_mit_krankengeld_cent: 1 },
    }).error?.issues[0]?.path,
  ).toEqual(["payload", "erstattet_mit_krankengeld_cent"]);
});

test("accepts omitted and non-empty residence IDs", () => {
  expect(EntrySchema.safeParse({ ...meta, kind: "n.wege", payload: wege }).success).toBe(true);
  const entry = { ...meta, kind: "n.wege", payload: { ...wege, wohnort_id: "old" } };
  expect(EntrySchema.parse(entry).payload).toEqual(entry.payload);
  expect(EntrySchema.safeParse({ ...entry, payload: { ...wege, wohnort_id: "" } }).success).toBe(false);
});
