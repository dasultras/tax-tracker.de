import * as z from "zod/mini";
import { ENTRY_LABELS } from "../entry-fields";
import { ART_LABELS } from "../steuer/kalender";
import { requestFields, YearAngabenSchema, yearQuestions } from "./tax-year";

export const setupPath = "/einrichtung";
export const receiptsPath = (jahr: number) => `/bescheinigungen/${jahr}`;

const summary = z.object({
  entryCount: z.number(),
  offenCount: z.number(),
  bruttoCent: z.number(),
  werbungskostenCent: z.number(),
});
const year = { jahr: z.number(), status: z.enum(["entwurf", "geprueft", "uebermittelt"]), summary };
const openQuestions = z.array(z.literal(yearQuestions));
const sectionCounts = z.record(z.enum(yearQuestions), z.object({ beantwortet: z.number(), gesamt: z.number() }));
export const yearsCard = z.object({ years: z.array(z.object(year)) });
export const yearCard = z.object({
  ...year,
  jahrescheck: z.optional(z.object({ offen: openQuestions, abschnitte: z.optional(sectionCounts) })),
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

const { antraege, kap, elstam_freibetrag, confirmedNo, verlust } = YearAngabenSchema.shape;
const webUrl = z.url({ protocol: /^https?$/ });
const requestValues = z.object({
  antraege,
  kap: z.object({ guenstiger: kap.shape.guenstiger }),
});
export const savedRequests = z.extend(requestValues, { confirmedNo });
export const yearEditor = z.object({
  jahr: z.number(),
  angaben: z.object({ beruf: z.string(), antraege, kap, elstam_freibetrag, confirmedNo, verlust }),
  jahrescheck: z.object({
    offen: openQuestions,
    relevant: openQuestions,
    hasKapCertificate: z.boolean(),
    hasKapEntries: z.boolean(),
    beruf: optionalString,
    sparzulageHinweis: optionalString,
    hilfen: z.object({
      elstam_freibetrag: z.string(),
      vortrag_festgestellt: z.string(),
    }),
  }),
});
export const taskCard = z.union([
  z.extend(requestValues, {
    jahr: z.number(),
    sparzulageHinweis: optionalString,
    guenstigerHinweis: optionalString,
    offen: z.optional(z.array(z.literal(requestFields))),
  }),
  z.object({
    jahr: z.number(),
    entries: z.array(z.object({ titel: z.string(), amountCent })),
    locked: z.boolean(),
    url: webUrl,
  }),
  z.object({
    profileComplete: z.boolean(),
    hasCertificate: z.boolean(),
    ericNoticeAcknowledged: z.boolean(),
    setupUrl: z.optional(webUrl),
    profileUrl: z.optional(webUrl),
    certificateUrl: z.optional(webUrl),
  }),
]);

export const documentsCard = z.object({
  structuredContent: z.object({
    documents: z.array(
      z.object({
        id: z.string(),
        klasse: z.enum(["B", "C"]),
        filename: optionalString,
        linkedSubmission: z.boolean(),
        linkedEntries: z.array(z.object({ jahr: z.number(), titel: z.string() })),
      }),
    ),
  }),
  _meta: z.object({ jahr: z.number(), canWrite: z.boolean(), url: webUrl }),
});
