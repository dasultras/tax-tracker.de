import { expect, test } from "bun:test";
import { YearAngabenSchema, type YearFact } from "./tax-year";

const angaben = {
  beruf: "Student",
  antraege: { verlustfeststellung: true },
  elstam_freibetrag: false,
  ergaenzend: "keine" as const,
  belege_nachgereicht: false,
  kap: { guenstiger: true, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};

test("accepts year details", () => {
  expect(YearAngabenSchema.parse(angaben)).toEqual(angaben);
  expect(
    YearAngabenSchema.safeParse({ ...angaben, ergaenzend: "vertieft", ergaenzend_text: "Siehe Anlage" }).success,
  ).toBe(true);
});

test("only records an explicit no for unanswered boolean fields", () => {
  const confirmedNo: YearFact[] = ["elstam_freibetrag", "verlust.vortrag_festgestellt"];
  expect(YearAngabenSchema.parse({ ...angaben, confirmedNo }).confirmedNo).toEqual(confirmedNo);
  expect(YearAngabenSchema.safeParse({ ...angaben, confirmedNo, elstam_freibetrag: true }).success).toBe(false);
  expect(YearAngabenSchema.safeParse({ ...angaben, confirmedNo: ["kap.guenstiger"] }).success).toBe(false);
});

test("accepts explicit zero but rejects invalid crypto proceeds", () => {
  for (const value of [0, 12345, -1, 0.1, 100_000_000_000_000]) {
    expect(YearAngabenSchema.safeParse({ ...angaben, krypto_ausserhalb_frist_cent: value }).success).toBe(
      value === 0 || value === 12345,
    );
  }
});

test("rejects ergaenzend_text without ergaenzend", () => {
  expect(YearAngabenSchema.safeParse({ ...angaben, ergaenzend_text: "Siehe Anlage" }).success).toBe(false);
});

test("requires explanatory text when a reason is selected", () => {
  expect(YearAngabenSchema.safeParse({ ...angaben, ergaenzend: "vertieft" }).error?.issues[0]?.path).toEqual([
    "ergaenzend_text",
  ]);
});
