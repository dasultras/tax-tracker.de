import { z } from "zod";
import type { TaxYearAngabenPatch } from "./mcp";
import { xmlText } from "./xml-text";

// INVARIANT: new years start with this value, and it must never be sent to the Finanzamt.
export const BERUF_PLACEHOLDER = "Nicht angegeben";

const yearFacts = ["elstam_freibetrag", "verlust.vortrag_festgestellt"] as const;
export type YearFact = (typeof yearFacts)[number];
const kapFields = ["kap.guenstiger", "kap.ueberpruefung", "kap.sparer_pb_nicht_erklaert_cent"] as const;
const waivers = [
  "verlust.verzicht_ruecktrag_gesamt",
  "verlust.verzicht_ruecktrag_so22",
  "verlust.verzicht_ruecktrag_so23",
] as const;
const confirmations = [...yearFacts, ...kapFields, ...waivers] as const;
const sections = {
  beruf: ["beruf"],
  kap: kapFields,
  elstam_freibetrag: ["elstam_freibetrag"],
  "verlust.vortrag_festgestellt": ["verlust.vortrag_festgestellt", "antraege.verlustfeststellung", ...waivers],
  antraege: ["antraege.spar_zulage", "antraege.kist_kap"],
} as const;
export type YearQuestion = keyof typeof sections;
export const yearQuestions = Object.keys(sections) as YearQuestion[];

function confirmationValues(values: TaxYearAngabenPatch) {
  return {
    elstam_freibetrag: values.elstam_freibetrag,
    "verlust.vortrag_festgestellt": values.verlust?.vortrag_festgestellt,
    "kap.guenstiger": values.kap?.guenstiger,
    "kap.ueberpruefung": values.kap?.ueberpruefung,
    "kap.sparer_pb_nicht_erklaert_cent": values.kap?.sparer_pb_nicht_erklaert_cent,
    "verlust.verzicht_ruecktrag_gesamt": values.verlust?.verzicht_ruecktrag_gesamt,
    "verlust.verzicht_ruecktrag_so22": values.verlust?.verzicht_ruecktrag_so22,
    "verlust.verzicht_ruecktrag_so23": values.verlust?.verzicht_ruecktrag_so23,
  };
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
      const values = confirmationValues(answers);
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

export function confirmedNoAfter(current: YearAngaben, values: Partial<ReturnType<typeof confirmationValues>>) {
  const confirmedNo = confirmations.filter((field) => {
    const value = values[field];
    if (value === undefined) return current.confirmedNo?.includes(field);
    return field === "kap.sparer_pb_nicht_erklaert_cent" ? value === null : value === false;
  });
  return confirmedNo.length ? confirmedNo : undefined;
}

export function mergeYearAnswers(current: YearAngaben, patch: TaxYearAngabenPatch): YearAngaben {
  const { elstam_freibetrag = current.elstam_freibetrag } = patch;
  const { vortrag_festgestellt = current.verlust.vortrag_festgestellt } = patch.verlust ?? {};
  const { sparer_pb_nicht_erklaert_cent = current.kap.sparer_pb_nicht_erklaert_cent } = patch.kap ?? {};
  return {
    ...current,
    beruf: patch.beruf ?? current.beruf,
    elstam_freibetrag: elstam_freibetrag ?? false,
    confirmedNo: confirmedNoAfter(current, confirmationValues(patch)),
    belege_nachgereicht: patch.belege_nachgereicht ?? current.belege_nachgereicht,
    antraege: { ...current.antraege, ...patch.antraege },
    kap: { ...current.kap, ...patch.kap, sparer_pb_nicht_erklaert_cent: sparer_pb_nicht_erklaert_cent ?? undefined },
    verlust: { ...current.verlust, ...patch.verlust, vortrag_festgestellt: vortrag_festgestellt ?? false },
  };
}

export function factAnswer(
  angaben: Pick<YearAngaben, "elstam_freibetrag" | "verlust" | "confirmedNo">,
  field: YearFact,
) {
  const yes = field === "elstam_freibetrag" ? angaben.elstam_freibetrag : angaben.verlust.vortrag_festgestellt;
  return yes || (angaben.confirmedNo?.includes(field) ? false : null);
}

export function isYearQuestionOpen(angaben: YearAngaben, field: "beruf" | "kap") {
  if (field === "beruf") return !angaben.beruf.trim() || angaben.beruf.trim() === BERUF_PLACEHOLDER;
  return !angaben.kap.guenstiger && !angaben.kap.ueberpruefung;
}

export function yearProgress(angaben: YearAngaben, relevant: readonly YearQuestion[]) {
  const values = {
    ...confirmationValues(angaben),
    beruf: !isYearQuestionOpen(angaben, "beruf"),
    "antraege.spar_zulage": angaben.antraege.spar_zulage,
    "antraege.kist_kap": angaben.antraege.kist_kap,
    "antraege.verlustfeststellung": angaben.antraege.verlustfeststellung,
  };
  const confirmed = new Set<string>(angaben.confirmedNo);
  const needsKap = relevant.includes("kap") && isYearQuestionOpen(angaben, "kap");
  const offen: YearQuestion[] = [];
  const skip: Partial<Record<YearQuestion, TaxYearAngabenPatch>> = {};
  const abschnitte = {} as Record<YearQuestion, { beantwortet: number; gesamt: number }>;
  for (const key of yearQuestions) {
    const fields = sections[key];
    const pending = fields.filter((field) => {
      const value = values[field];
      if (field.startsWith("antraege.")) return value === undefined;
      if (needsKap && (field === "kap.guenstiger" || field === "kap.ueberpruefung")) return true;
      return !confirmed.has(field) && value !== true && !(typeof value === "number" && value >= 0);
    });
    abschnitte[key] = { beantwortet: fields.length - pending.length, gesamt: fields.length };
    if (!pending.length) continue;
    offen.push(key);
    if (key === "beruf" || key === "elstam_freibetrag") continue;
    if (key === "kap" && (needsKap || (angaben.kap.sparer_pb_nicht_erklaert_cent ?? 0) < 0)) continue;
    if (key === "verlust.vortrag_festgestellt" && relevant.includes(key) && pending.includes(key)) continue;
    const patch: TaxYearAngabenPatch = {};
    for (const field of pending) {
      const [group, name] = field.split(".");
      if (name && (group === "kap" || group === "antraege" || group === "verlust"))
        Object.assign((patch[group] ??= {}), { [name]: field === "kap.sparer_pb_nicht_erklaert_cent" ? null : false });
    }
    skip[key] = patch;
  }
  return { abschnitte, offen, skip };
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
