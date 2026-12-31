import { expect, test } from "bun:test";
import {
  answerPatch,
  defaultAngaben,
  factAnswer,
  mergeYearAnswers,
  openRequests,
  SPARER_PB,
  yearFields,
  yearProgress,
  YearAngabenSchema,
  type YearAngaben,
  type YearAnswer,
} from "./tax-year";

const noKap = { hasKapCertificate: false, hasKapEntries: false };
const bankKap = { hasKapCertificate: true, hasKapEntries: true };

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
  const confirmedNo = ["elstam_freibetrag" as const, "verlust.vortrag_festgestellt" as const];
  expect(YearAngabenSchema.parse({ ...angaben, confirmedNo }).confirmedNo).toEqual(confirmedNo);
  expect(YearAngabenSchema.safeParse({ ...angaben, confirmedNo, elstam_freibetrag: true }).success).toBe(false);
  expect(YearAngabenSchema.safeParse({ ...angaben, confirmedNo: ["kap.guenstiger"] }).success).toBe(false);
  expect(YearAngabenSchema.safeParse({ ...defaultAngaben, confirmedNo: ["kap.guenstiger"] }).success).toBe(true);
  expect(YearAngabenSchema.safeParse({ ...defaultAngaben, confirmedNo: ["beruf"] }).success).toBe(false);
});

test("counts explicit answers, including zero, without inferring answers from defaults", () => {
  const { abschnitte, offen } = yearProgress(defaultAngaben, [], noKap);
  expect(offen).toHaveLength(5);
  expect(Object.values(abschnitte).every((section) => section.beantwortet === 0)).toBe(true);
  const partial = mergeYearAnswers(defaultAngaben, {
    beruf: "IT",
    kap: { sparer_pb_nicht_erklaert_cent: 0 },
    verlust: { vortrag_festgestellt: false, verzicht_ruecktrag_so22: true },
    antraege: { kist_kap: false },
  });
  expect(yearProgress(partial, [], noKap).abschnitte).toMatchObject({
    beruf: { beantwortet: 1, gesamt: 1 },
    kap: { beantwortet: 1, gesamt: 3 },
    "verlust.vortrag_festgestellt": { beantwortet: 2, gesamt: 5 },
    antraege: { beantwortet: 1, gesamt: 2 },
  });
});

test("only dismisses unanswered choices and reopens KAP when a certificate needs a decision", () => {
  let year = mergeYearAnswers(defaultAngaben, {
    antraege: { spar_zulage: true },
    verlust: { vortrag_festgestellt: true },
  });
  const { skip } = yearProgress(year, [], noKap);
  expect(skip.beruf).toBeUndefined();
  expect(skip.antraege).toEqual(["antraege.kist_kap"]);
  for (const fields of Object.values(skip))
    year = mergeYearAnswers(year, answerPatch(fields.map((field) => [field, false])));
  expect(year.antraege.spar_zulage).toBe(true);
  expect(year.verlust.vortrag_festgestellt).toBe(true);
  expect(year.kap.sparer_pb_nicht_erklaert_cent).toBeUndefined();
  expect(yearProgress(year, [], noKap).offen).toEqual(["beruf", "elstam_freibetrag"]);
  const required = yearProgress(year, ["kap"], bankKap);
  expect(required.offen).toContain("kap");
  expect(required.skip.kap).toBeUndefined();
  expect(yearProgress(mergeYearAnswers(year, { kap: { ueberpruefung: true } }), ["kap"], bankKap).offen).not.toContain(
    "kap",
  );
  expect(
    yearProgress(defaultAngaben, ["verlust.vortrag_festgestellt"], noKap).skip["verlust.vortrag_festgestellt"],
  ).toBeUndefined();
});

const saved = (year: YearAngaben): YearAngaben => YearAngabenSchema.parse(JSON.parse(JSON.stringify(year)));

test.each([...yearFields])("answers and reopens %s on its own", (field) => {
  const others = yearFields.filter((other) => other !== field);
  const base = mergeYearAnswers(defaultAngaben, answerPatch(others.map((other) => [other, false])));
  const set = (year: typeof base, answer: boolean | null) => mergeYearAnswers(year, answerPatch([[field, answer]]));
  expect(factAnswer(base, field)).toBeNull();
  const declined = saved(set(base, false));
  expect(factAnswer(declined, field)).toBe(false);
  expect(saved(set(declined, null))).toEqual(saved(base));
  if (field !== SPARER_PB) expect(factAnswer(saved(set(declined, true)), field)).toBe(true);
  expect(others.map((other) => factAnswer(set(declined, null), other))).toEqual(others.map(() => false));
});

const withAllowance = (answer: YearAnswer) => mergeYearAnswers(defaultAngaben, answerPatch([[SPARER_PB, answer]]));

test("keeps an open, zero, positive and declined allowance apart", () => {
  for (const answer of [null, 0, 1234, false]) expect(factAnswer(withAllowance(answer), SPARER_PB)).toBe(answer);
  expect(withAllowance(false).kap.sparer_pb_nicht_erklaert_cent).toBeUndefined();
  const replaced = mergeYearAnswers(withAllowance(false), answerPatch([[SPARER_PB, 0]]));
  expect(replaced.confirmedNo).toBeUndefined();
  expect(mergeYearAnswers(withAllowance(1234), { beruf: "IT" }).kap.sparer_pb_nicht_erklaert_cent).toBe(1234);
});

test("treats unconfirmed defaults of existing years as open requests", () => {
  const year = { ...defaultAngaben, antraege: { spar_zulage: false } };
  expect(openRequests(year)).toEqual(["antraege.kist_kap", "kap.guenstiger", "antraege.verlustfeststellung"]);
  expect(openRequests({ ...year, confirmedNo: ["kap.guenstiger"] })).not.toContain("kap.guenstiger");
});

test("counts two declined KAP checks but reports the missing decision instead of completing the section", () => {
  const both = answerPatch([
    ["kap.guenstiger", false],
    ["kap.ueberpruefung", false],
  ]);
  const partial = yearProgress(mergeYearAnswers(defaultAngaben, both), ["kap"], bankKap);
  expect(partial).toMatchObject({
    kapProblem: { code: "kap-antrag" },
    abschnitte: { kap: { beantwortet: 2, gesamt: 3 } },
  });
  const declined = mergeYearAnswers(withAllowance(false), both);
  const conflict = yearProgress(declined, ["kap"], bankKap);
  expect(conflict.abschnitte.kap).toEqual({ beantwortet: 3, gesamt: 3 });
  expect(conflict.kapProblem?.code).toBe("kap-antrag");
  expect(conflict.offen).toContain("kap");
  expect(conflict.skip.kap).toBeUndefined();
  const irrelevant = yearProgress(declined, [], noKap);
  expect(irrelevant.kapProblem).toBeUndefined();
  expect(irrelevant.offen).not.toContain("kap");
  const undecided = mergeYearAnswers(declined, answerPatch([["kap.guenstiger", null]]));
  expect(yearProgress(undecided, ["kap"], bankKap)).toMatchObject({
    kapProblem: undefined,
    abschnitte: { kap: { beantwortet: 2, gesamt: 3 } },
  });
});

test.each([
  { guenstiger: true, ueberpruefung: false, amount: 0, bank: false },
  { guenstiger: false, ueberpruefung: true, amount: 0, bank: false },
  { guenstiger: true, ueberpruefung: false, amount: 10000, bank: true },
])("keeps conflicting KAP answers open (%o)", ({ guenstiger, ueberpruefung, amount, bank }) => {
  const year = mergeYearAnswers(withAllowance(amount), { kap: { guenstiger, ueberpruefung } });
  const progress = yearProgress(year, [], { hasKapCertificate: bank, hasKapEntries: bank });
  expect(progress.abschnitte.kap).toEqual({ beantwortet: 3, gesamt: 3 });
  expect(progress.offen).toContain("kap");
});

test("reopens one KAP answer from 2 of 3 without touching the others", () => {
  const year = mergeYearAnswers(
    defaultAngaben,
    answerPatch([
      ["kap.guenstiger", true],
      ["kap.ueberpruefung", false],
    ]),
  );
  expect(yearProgress(year, ["kap"], bankKap).abschnitte.kap.beantwortet).toBe(2);
  expect(yearProgress(year, ["kap"], bankKap).skip.kap).toBeUndefined();
  const reopened = mergeYearAnswers(year, answerPatch([["kap.ueberpruefung", null]]));
  const { abschnitte, skip } = yearProgress(reopened, ["kap"], bankKap);
  expect(abschnitte.kap.beantwortet).toBe(1);
  expect(skip.kap).toEqual(["kap.ueberpruefung", SPARER_PB]);
  expect(factAnswer(reopened, "kap.guenstiger")).toBe(true);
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
