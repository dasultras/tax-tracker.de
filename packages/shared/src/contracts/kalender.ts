import { z } from "zod";

export const REGEL_ARTEN = ["fahrt", "homeoffice"] as const;
export const AUSNAHME_ARTEN = ["fahrt", "homeoffice", "dienstreise", "urlaub", "krank"] as const;

const staetteRequirement = ({ art, staette_id }: { art: string; staette_id?: string }) =>
  art === "fahrt" ? staette_id !== undefined : staette_id === undefined;
const staetteInvalid = { message: "staette_id is required for fahrt and not allowed otherwise", path: ["staette_id"] };
const periodValid = ({ ab, bis }: { ab: string; bis?: string }) => !bis || ab <= bis;
const periodInvalid = { message: "bis must not be before ab", path: ["bis"] };

export const TagesregelSchema = z
  .strictObject({
    art: z.enum(REGEL_ARTEN),
    staette_id: z.string().min(1).optional(),
    wochentage: z
      .array(z.int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length, { message: "wochentage must be unique" })
      .describe("ISO-Wochentage, 1 = Montag bis 7 = Sonntag"),
    alle_n_wochen: z.int().min(1).max(52).describe("1 = jede Woche, 2 = jede zweite Woche ab dem Startdatum"),
    ab: z.iso.date(),
    bis: z.iso.date().optional(),
  })
  .refine(staetteRequirement, staetteInvalid)
  .refine(periodValid, periodInvalid);

export const AusnahmeSchema = z
  .strictObject({
    art: z.enum(AUSNAHME_ARTEN),
    staette_id: z.string().min(1).optional(),
    ab: z.iso.date(),
    bis: z.iso.date(),
  })
  .refine(staetteRequirement, staetteInvalid)
  .refine(periodValid, periodInvalid);

export const RegelEndeSchema = z.strictObject({ bis: z.iso.date().describe("Letzter Tag, an dem die Regel gilt") });

export type Tagesregel = z.infer<typeof TagesregelSchema>;
export type Ausnahme = z.infer<typeof AusnahmeSchema>;
export type GespeicherteRegel = Tagesregel & { id: string };
export type GespeicherteAusnahme = Ausnahme & { id: string };
