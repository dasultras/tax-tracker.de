import { z } from "zod";
import type { TaxYearAngabenPatch } from "./mcp";
import { xmlText } from "./xml-text";

// INVARIANT: new years start with this value, and it must never be sent to the Finanzamt.
export const BERUF_PLACEHOLDER = "Nicht angegeben";

export const SPARER_PB = "kap.sparer_pb_nicht_erklaert_cent";

export const answerSections = {
  kap: ["kap.guenstiger", "kap.ueberpruefung", SPARER_PB],
  elstam_freibetrag: ["elstam_freibetrag"],
  "verlust.vortrag_festgestellt": [
    "verlust.vortrag_festgestellt",
    "antraege.verlustfeststellung",
    "verlust.verzicht_ruecktrag_gesamt",
    "verlust.verzicht_ruecktrag_so22",
    "verlust.verzicht_ruecktrag_so23",
  ],
  antraege: ["antraege.spar_zulage", "antraege.kist_kap"],
} as const;
export type YearQuestion = "beruf" | keyof typeof answerSections;
export const yearQuestions = ["beruf", ...Object.keys(answerSections)] as YearQuestion[];
export const yearFields = Object.values(answerSections).flat();
export type YearField = (typeof yearFields)[number];
export type YearChoice = Exclude<YearField, typeof SPARER_PB>;
export type YearAnswer = boolean | number | null;
export const requestFields = [
  "antraege.spar_zulage",
  "antraege.kist_kap",
  "kap.guenstiger",
  "antraege.verlustfeststellung",
] as const satisfies YearField[];

type RequestField = Extract<YearField, `antraege.${string}`>;
const isRequest = (field: YearField): field is RequestField => field.startsWith("antraege.");
const confirmations = yearFields.filter((field): field is Exclude<YearField, RequestField> => !isRequest(field));

export function answerValues(values: TaxYearAngabenPatch) {
  return {
    elstam_freibetrag: values.elstam_freibetrag,
    "verlust.vortrag_festgestellt": values.verlust?.vortrag_festgestellt,
    "verlust.verzicht_ruecktrag_gesamt": values.verlust?.verzicht_ruecktrag_gesamt,
    "verlust.verzicht_ruecktrag_so22": values.verlust?.verzicht_ruecktrag_so22,
    "verlust.verzicht_ruecktrag_so23": values.verlust?.verzicht_ruecktrag_so23,
    "kap.guenstiger": values.kap?.guenstiger,
    "kap.ueberpruefung": values.kap?.ueberpruefung,
    [SPARER_PB]: values.kap?.sparer_pb_nicht_erklaert_cent,
    "antraege.spar_zulage": values.antraege?.spar_zulage,
    "antraege.kist_kap": values.antraege?.kist_kap,
    "antraege.verlustfeststellung": values.antraege?.verlustfeststellung,
  } satisfies Record<YearField, YearAnswer | undefined>;
}

export const YearAngabenSchema = z
  .strictObject({
    beruf: xmlText(25),
    antraege: z.strictObject({
      spar_zulage: z.boolean().optional(),
      kist_kap: z.boolean().optional(),
      verlustfeststellung: z.boolean().optional(),
    }),
    elstam_freibetrag: z.boolean(),
    confirmedNo: z.array(z.enum(confirmations)).max(confirmations.length).optional(),
    ergaenzend: z.enum(["keine", "nicht_erklaerbar", "abweichend", "vertieft", "mehrere"]),
    ergaenzend_text: xmlText(999).optional(),
    belege_nachgereicht: z.boolean(),
    krypto_ausserhalb_frist_cent: z.int().min(0).max(99_999_999_999_999).optional(),
    kap: z.strictObject({
      guenstiger: z.boolean(),
      ueberpruefung: z.boolean(),
      sparer_pb_nicht_erklaert_cent: z.int().nonnegative().optional(),
    }),
    verlust: z.strictObject({
      vortrag_festgestellt: z.boolean(),
      verzicht_ruecktrag_gesamt: z.boolean(),
      verzicht_ruecktrag_so22: z.boolean(),
      verzicht_ruecktrag_so23: z.boolean(),
    }),
  })
  .refine(
    ({ confirmedNo = [], ...answers }) => {
      const values = answerValues(answers);
      return (
        new Set(confirmedNo).size === confirmedNo.length &&
        confirmedNo.every((field) => values[field] === false || values[field] === undefined)
      );
    },
    { path: ["confirmedNo"], message: "Only negative answers can be confirmed as no" },
  )
  .refine((angaben) => angaben.ergaenzend !== "keine" || angaben.ergaenzend_text === undefined, {
    message: "ergaenzend_text requires ergaenzend",
    path: ["ergaenzend_text"],
  })
  .refine((angaben) => angaben.ergaenzend === "keine" || angaben.ergaenzend_text !== undefined, {
    message: "ergaenzend requires ergaenzend_text",
    path: ["ergaenzend_text"],
  });

export type YearAngaben = z.infer<typeof YearAngabenSchema>;

type Answers = TaxYearAngabenPatch & Pick<YearAngaben, "confirmedNo">;

export function factAnswer(angaben: Answers, field: YearChoice): boolean | null;
export function factAnswer(angaben: Answers, field: YearField): YearAnswer;
export function factAnswer(angaben: Answers, field: YearField): YearAnswer {
  const value = answerValues(angaben)[field];
  if (value || value === 0) return value;
  if (isRequest(field)) return value === false ? false : null;
  return angaben.confirmedNo?.includes(field) ? false : null;
}

export function openRequests(angaben: Answers) {
  return requestFields.filter((field) => factAnswer(angaben, field) === null);
}

function assign(target: TaxYearAngabenPatch, field: YearField, value: YearAnswer | undefined) {
  const [group, name] = field.split(".");
  if (name && (group === "kap" || group === "antraege" || group === "verlust"))
    Object.assign((target[group] ??= {}), { [name]: value });
  else target.elstam_freibetrag = value === true;
}

export function answerPatch(answers: Iterable<readonly [YearField, YearAnswer]>): TaxYearAngabenPatch {
  const patch: TaxYearAngabenPatch = {};
  for (const [field, answer] of answers) {
    if (answer === null) (patch.zuruecknehmen ??= []).push(field);
    else assign(patch, field, field === SPARER_PB && answer === false ? null : answer);
  }
  return patch;
}

export function mergeYearAnswers(current: YearAngaben, patch: TaxYearAngabenPatch): YearAngaben {
  const { elstam_freibetrag = current.elstam_freibetrag, zuruecknehmen = [] } = patch;
  const { vortrag_festgestellt = current.verlust.vortrag_festgestellt } = patch.verlust ?? {};
  const { sparer_pb_nicht_erklaert_cent = current.kap.sparer_pb_nicht_erklaert_cent } = patch.kap ?? {};
  const values = answerValues(patch);
  const confirmedNo = confirmations.filter((field) => {
    if (zuruecknehmen.includes(field)) return false;
    const value = values[field];
    if (value === undefined) return current.confirmedNo?.includes(field);
    return field === SPARER_PB ? value === null : value === false;
  });
  const next: YearAngaben = {
    ...current,
    beruf: patch.beruf ?? current.beruf,
    elstam_freibetrag: elstam_freibetrag ?? false,
    confirmedNo: confirmedNo.length ? confirmedNo : undefined,
    belege_nachgereicht: patch.belege_nachgereicht ?? current.belege_nachgereicht,
    antraege: { ...current.antraege, ...patch.antraege },
    kap: { ...current.kap, ...patch.kap, sparer_pb_nicht_erklaert_cent: sparer_pb_nicht_erklaert_cent ?? undefined },
    verlust: { ...current.verlust, ...patch.verlust, vortrag_festgestellt: vortrag_festgestellt ?? false },
  };
  for (const field of zuruecknehmen) assign(next, field, isRequest(field) || field === SPARER_PB ? undefined : false);
  return next;
}

export function isYearQuestionOpen(angaben: YearAngaben, field: "beruf" | "kap") {
  if (field === "beruf") return !angaben.beruf.trim() || angaben.beruf.trim() === BERUF_PLACEHOLDER;
  return !angaben.kap.guenstiger && !angaben.kap.ueberpruefung;
}

type KapContext = { hasKapCertificate: boolean; hasKapEntries: boolean };

export const kapEntryHint = "Erfasse Kapitalerträge, sonst fehlt die Günstigerprüfung.";

export function kapChecks(angaben: YearAngaben, required: boolean, context: KapContext | null) {
  const { kap } = angaben;
  const needsKap = required && isYearQuestionOpen(angaben, "kap");
  const fehler: { code: string; text: string; ref: { angabe: "kap" | (typeof answerSections.kap)[number] } }[] = [];
  if (needsKap)
    fehler.push({
      code: "kap-antrag",
      text: "Wähle eine Prüfung für die Anlage KAP.",
      ref: { angabe: "kap" },
    });
  if (kap.ueberpruefung && context?.hasKapCertificate === false)
    fehler.push({
      code: "kap-ueberpruefung-ohne-bescheinigung",
      text: "Ergänze die Jahressteuerbescheinigung der Bank.",
      ref: { angabe: "kap.ueberpruefung" },
    });
  if (kap.guenstiger && (kap.sparer_pb_nicht_erklaert_cent ?? 0) > 0)
    fehler.push({
      code: "kap-guenstiger-sppb-nicht-erklaert",
      text: "Bei Günstigerprüfung muss der Pauschbetrag für übrige Erträge 0 € sein.",
      ref: { angabe: SPARER_PB },
    });
  const hinweis =
    kap.guenstiger && context?.hasKapEntries === false
      ? { code: "kap-guenstiger-ohne-eintraege", text: kapEntryHint, ref: { angabe: "kap.guenstiger" } }
      : undefined;
  return { fehler, hinweis, needsKap };
}

export function yearProgress(angaben: YearAngaben, relevant: readonly YearQuestion[], context: KapContext | null) {
  const { fehler, hinweis, needsKap } = kapChecks(angaben, relevant.includes("kap"), context);
  const bothDeclined =
    factAnswer(angaben, "kap.guenstiger") === false && factAnswer(angaben, "kap.ueberpruefung") === false;
  const kapErrors = needsKap && !bothDeclined ? [] : fehler;
  const kapProblem = kapErrors[0] ?? hinweis;
  const offen: YearQuestion[] = [];
  const skip: Partial<Record<YearQuestion, YearField[]>> = {};
  const abschnitte = {} as Record<YearQuestion, { beantwortet: number; gesamt: number }>;
  for (const key of yearQuestions) {
    if (key === "beruf") {
      const open = isYearQuestionOpen(angaben, key);
      abschnitte[key] = { beantwortet: open ? 0 : 1, gesamt: 1 };
      if (open) offen.push(key);
      continue;
    }
    const fields: readonly YearField[] = answerSections[key];
    const pending = fields.filter((field) => {
      const answer = factAnswer(angaben, field);
      return answer === null || (typeof answer === "number" && answer < 0);
    });
    abschnitte[key] = { beantwortet: fields.length - pending.length, gesamt: fields.length };
    if (pending.length || (key === "kap" && kapProblem)) offen.push(key);
    if (!pending.length || key === "elstam_freibetrag" || (pending.length === 1 && pending[0] === SPARER_PB)) continue;
    if (key === "kap" && (needsKap || (angaben.kap.sparer_pb_nicht_erklaert_cent ?? 0) < 0)) continue;
    if (key === "verlust.vortrag_festgestellt" && relevant.includes(key) && pending.includes(key)) continue;
    skip[key] = pending;
  }
  return { abschnitte, offen, skip, kapProblem, kapErrors, kapHint: hinweis?.text };
}

export const defaultAngaben: YearAngaben = {
  beruf: BERUF_PLACEHOLDER,
  antraege: {},
  elstam_freibetrag: false,
  ergaenzend: "keine",
  belege_nachgereicht: false,
  kap: { guenstiger: false, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};
