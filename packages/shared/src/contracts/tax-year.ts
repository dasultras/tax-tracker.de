import { z } from "zod";
import { xmlText } from "./xml-text";

// INVARIANT: new years start with this value, and it must never be sent to the Finanzamt.
export const BERUF_PLACEHOLDER = "Nicht angegeben";

const yearFacts = ["elstam_freibetrag", "verlust.vortrag_festgestellt"] as const;
export type YearFact = (typeof yearFacts)[number];
export type YearQuestion = "beruf" | "kap" | YearFact;

export const YearAngabenSchema = z
  .strictObject({
    beruf: xmlText(25),
    antraege: z.strictObject({
      spar_zulage: z.boolean().optional(),
      kist_kap: z.boolean().optional(),
      verlustfeststellung: z.boolean().optional(),
    }),
    elstam_freibetrag: z.boolean(),
    confirmedNo: z.array(z.enum(yearFacts)).max(yearFacts.length).optional(),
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
    ({ confirmedNo = [], elstam_freibetrag, verlust }) =>
      new Set(confirmedNo).size === confirmedNo.length &&
      !(elstam_freibetrag && confirmedNo.includes("elstam_freibetrag")) &&
      !(verlust.vortrag_festgestellt && confirmedNo.includes("verlust.vortrag_festgestellt")),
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

export function confirmedNoAfter(current: YearAngaben, patch: Partial<Record<YearFact, boolean | null>>) {
  const fields = yearFacts.filter((field) =>
    patch[field] === undefined ? current.confirmedNo?.includes(field) : patch[field] === false,
  );
  return fields.length ? fields : undefined;
}

export function factAnswer(
  angaben: Pick<YearAngaben, "elstam_freibetrag" | "verlust" | "confirmedNo">,
  field: YearFact,
) {
  const yes = field === "elstam_freibetrag" ? angaben.elstam_freibetrag : angaben.verlust.vortrag_festgestellt;
  return yes || (angaben.confirmedNo?.includes(field) ? false : null);
}

export function isYearQuestionOpen(angaben: YearAngaben, field: YearQuestion) {
  if (field === "beruf") return !angaben.beruf.trim() || angaben.beruf.trim() === BERUF_PLACEHOLDER;
  if (field === "kap") return !angaben.kap.guenstiger && !angaben.kap.ueberpruefung;
  return factAnswer(angaben, field) === null;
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
