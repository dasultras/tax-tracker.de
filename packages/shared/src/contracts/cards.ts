import * as z from "zod/mini";
import { ENTRY_LABELS } from "../entry-fields";
import { ART_LABELS } from "../steuer/kalender";

const summary = z.object({
  entryCount: z.number(),
  offenCount: z.number(),
  bruttoCent: z.number(),
  werbungskostenCent: z.number(),
});
const year = { jahr: z.number(), status: z.enum(["entwurf", "geprueft", "uebermittelt"]), summary };
export const yearsCard = z.object({ years: z.array(z.object(year)) });
export const yearCard = z.object({
  ...year,
  vorschau: z.object({ pauschbetragCent: z.number(), ueberPauschbetragCent: z.number() }),
  submission: z.nullable(z.object({ stale: z.boolean() })),
});

const optionalString = z.optional(z.string());
export const savedEntry = z.object({
  id: z.string(),
  updatedAt: z.string(),
  titel: z.string(),
  datum: optionalString,
  kind: z.literal(Object.keys(ENTRY_LABELS) as (keyof typeof ENTRY_LABELS)[]),
  payload: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  herkunft: z.string(),
  documentId: optionalString,
});
const amountCent = z.nullable(z.number());
export const listedEntries = z.object({
  structuredContent: z.object({ entries: z.array(z.extend(savedEntry, { amountCent })) }),
  _meta: z.object({ canWrite: z.boolean() }),
});
export const entryMetaSchema = z.object({
  jahr: z.number(),
  amountCent,
  canWrite: z.boolean(),
});
export const calendarCard = z.object({
  structuredContent: z.object({
    jahr: z.number(),
    ausnahmen: z.array(z.object({ id: z.string(), ab: z.string(), bis: z.string() })),
  }),
  _meta: z.object({
    canWrite: z.boolean(),
    monat: z.number(),
    staetten: z.array(z.object({ id: z.string(), name: z.string() })),
    tage: z.array(
      z.object({
        datum: z.string(),
        art: z.literal(Object.keys(ART_LABELS) as (keyof typeof ART_LABELS)[]),
        ausnahme_id: optionalString,
      }),
    ),
  }),
});
export type SavedEntry = z.infer<typeof savedEntry>;
