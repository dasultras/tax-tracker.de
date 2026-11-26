import { z } from "zod";
import { JAHRESWERTE } from "../steuer/jahreswerte";
import { xmlText } from "./xml-text";

export const HERKUNFT = ["beleg", "nutzer", "geschaetzt"] as const;

const GWG_NETTO_CENT = JAHRESWERTE[2025].gwg_netto_cent;
const cent = z.int().nonnegative();
const count = z.int().nonnegative();
const days = z.int().positive().max(366);

const meta = {
  titel: xmlText(999),
  datum: z.iso.date().optional(),
  herkunft: z.enum(HERKUNFT),
  via: z.string().min(1),
  documentId: z.string().min(1).optional(),
  idempotencyKey: z.string().min(1).optional(),
};

function entry<const Kind extends string, Payload extends z.ZodType>(kind: Kind, payload: Payload) {
  return z.strictObject({ ...meta, kind: z.literal(kind), payload });
}

const reiseBase = {
  tage: days,
  uebernachtung_cent: cent.optional(),
  reisenebenkosten_cent: cent.optional(),
  erstattung_cent: cent.optional(),
};

export const EntrySchema = z.discriminatedUnion("kind", [
  entry(
    "lstb",
    z.strictObject({
      arbeitgeber_label: xmlText(999),
      steuerklasse: z.int().min(1).max(6),
      brutto_cent: cent,
      lohnsteuer_cent: cent,
      soli_cent: cent,
      kist_cent: cent,
      rv_an_cent: cent,
      rv_ag_cent: cent,
      kv_an_cent: cent,
      pv_an_cent: cent,
      av_an_cent: cent,
      ag_fahrt_stfrei_cent: cent.optional(),
      ag_fahrt_pausch_cent: cent.optional(),
      kv_zuschuss_24a_cent: cent.optional(),
      kv_zuschuss_24b_cent: cent.optional(),
      kv_zuschuss_24c_cent: cent.optional(),
    }),
  ),
  entry(
    "n.wege",
    z
      .strictObject({
        staette_id: z.string().min(1),
        von: z.iso.date(),
        bis: z.iso.date(),
        tage: days.describe("Arbeitstage mit tatsächlicher Fahrt zur ersten Tätigkeitsstätte im Zeitraum"),
        km: z
          .int()
          .positive()
          .describe("Einfache Entfernung Wohnung–erste Tätigkeitsstätte in ganzen km (nicht Hin- und Rückweg)"),
        km_pkw: count,
        km_sammel: count,
        km_oepnv: count,
        oepnv_kosten_cent: cent.optional(),
        ziel: z.literal([1, 2]).optional(),
      })
      .refine((wege) => wege.km_pkw + wege.km_sammel + wege.km_oepnv === wege.km, {
        message: "km_pkw + km_sammel + km_oepnv must equal km",
        path: ["km"],
      })
      .refine((wege) => wege.von <= wege.bis, {
        message: "von must not be after bis",
        path: ["bis"],
      }),
  ),
  entry("n.homeoffice", z.strictObject({ tage: days, kein_anderer_arbeitsplatz: z.boolean().optional() })),
  entry(
    "n.arbeitsmittel",
    z
      .strictObject({
        betrag_cent: cent.describe("Kaufpreis brutto inkl. USt in Cent"),
        ust_pct: z
          .literal([19, 7, 0])
          .describe("Enthaltener USt-Satz in Prozent (19, 7 oder 0) für die Netto-GWG-Prüfung"),
        beruflicher_anteil_pct: z.literal(100),
        ist_computer: z.boolean().optional(),
        nutzungsdauer_jahre: z.int().positive().optional(),
      })
      .refine(
        (item) =>
          item.ist_computer === true ||
          Math.round(item.betrag_cent / (1 + item.ust_pct / 100)) <= GWG_NETTO_CENT ||
          item.nutzungsdauer_jahre !== undefined,
        {
          message: "nutzungsdauer_jahre is required above GWG limit",
          path: ["nutzungsdauer_jahre"],
        },
      ),
  ).extend({ datum: z.iso.date().describe("Kaufdatum (JJJJ-MM-TT)") }),
  entry("n.berufsverband", z.strictObject({ betrag_cent: cent, gewerkschaft: z.boolean() })),
  entry("n.fortbildung", z.strictObject({ betrag_cent: cent, zuschuss_cent: cent.optional() })),
  entry(
    "n.reise",
    z.union([
      z.strictObject({ ...reiseBase, firmenwagen: z.literal(true) }),
      z.strictObject({
        ...reiseBase,
        firmenwagen: z.literal(false).optional(),
        km_gefahren: z.int().positive(),
        fahrzeug: z.enum(["pkw", "sonst_motor"]),
      }),
      z.strictObject({
        ...reiseBase,
        firmenwagen: z.literal(false).optional(),
        fahrtkosten_cent: cent,
      }),
    ]),
  ),
  entry(
    "n.verpflegung",
    z.strictObject({
      tage_8h: count,
      tage_anab: count,
      tage_24h: count,
      kuerzung_cent: cent.optional(),
      erstattung_cent: cent.optional(),
    }),
  ),
  entry(
    "n.sonstige",
    z.strictObject({ betrag_cent: cent, art: z.enum(["kontofuehrung", "bewerbung", "umzug", "sonstige"]) }),
  ),
  entry("offen", z.strictObject({ betrag_cent: cent.optional() })),
]);

export type Entry = z.infer<typeof EntrySchema>;
