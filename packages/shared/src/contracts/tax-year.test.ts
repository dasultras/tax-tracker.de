import { expect, test } from "bun:test";
import { YearAngabenSchema } from "./tax-year";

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

test("rejects ergaenzend_text without ergaenzend", () => {
  expect(YearAngabenSchema.safeParse({ ...angaben, ergaenzend_text: "Siehe Anlage" }).success).toBe(false);
});

test("requires explanatory text when a reason is selected", () => {
  expect(YearAngabenSchema.safeParse({ ...angaben, ergaenzend: "vertieft" }).error?.issues[0]?.path).toEqual([
    "ergaenzend_text",
  ]);
});
