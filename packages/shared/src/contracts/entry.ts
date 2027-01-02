import { addYears, isAfter, parseISO } from "date-fns";
import { z } from "zod";
import { GWG_NETTO_CENT } from "../steuer/jahreswerte";
import { xmlText } from "./xml-text";

export const HERKUNFT_EINGABE = ["beleg", "nutzer", "geschaetzt"] as const;
export const HERKUNFT = [...HERKUNFT_EINGABE, "edaten"] as const;

export const DEFAULT_WORK_SHARE_PCT = 100;
export const workSharePct = z.int().min(1).max(100);

const cent = z.int().nonnegative();
const signedCent = z.int();
const count = z.int().nonnegative();
const days = z.int().positive().max(366);

// WHY: keep wallet addresses, IBANs and long account identifiers out of Class C labels and ERiC XML text
const IDENTIFIER_PATTERNS = [
  /\b0x[0-9a-f]{32,}\b/i,
  /\b(?:bc1|tb1)[a-z0-9]{20,}\b/i,
  /\b[a-z]{2}\d{2}(?:[\s-]?[a-z0-9]){10,30}\b/i,
  /\b[0-9a-f]{24,}\b/i,
  /\b(?=[a-z0-9]{26,}\b)(?=.*\d)(?=.*[a-z])[a-z0-9]{26,}\b/i,
];

function noIdentifierText(max: number) {
  return xmlText(max).refine((value) => !IDENTIFIER_PATTERNS.some((pattern) => pattern.test(value)), {
    message: "must not contain wallet addresses, IBANs or account identifiers",
  });
}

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

const travelBase = {
  tage: days,
  uebernachtung_cent: cent.optional(),
  reisenebenkosten_cent: cent.optional(),
  erstattung_cent: cent.optional(),
};
const travelMileage = { km_gefahren: z.int().positive(), fahrzeug: z.enum(["pkw", "sonst_motor"]) };
const travelFare = { fahrtkosten_cent: cent };
export const travelFields = z
  .strictObject({ ...travelMileage, ...travelFare, firmenwagen: z.boolean() })
  .partial()
  .extend(travelBase);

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
        staette_id: z.string().min(1).describe("Tätigkeitsstätte; Fahrtage und Zeitraum kommen aus dem Kalender"),
        wohnort_id: z
          .string()
          .min(1)
          .optional()
          .describe("Wohnort-ID der Strecke aus get_kalender.strecken. Neue Einträge mit konkreter ID erfassen."),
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
      }),
  ),
  entry(
    "n.homeoffice",
    z
      .strictObject({ kein_anderer_arbeitsplatz: z.boolean().optional() })
      .describe("Homeoffice-Tage kommen aus dem Kalender"),
  ),
  entry(
    "n.arbeitsmittel",
    z
      .strictObject({
        betrag_cent: cent.describe("Kaufpreis brutto inkl. USt in Cent"),
        ust_pct: z
          .literal([19, 7, 0])
          .describe("Enthaltener USt-Satz in Prozent (19, 7 oder 0) für die Netto-GWG-Prüfung"),
        beruflicher_anteil_pct: workSharePct.default(DEFAULT_WORK_SHARE_PCT),
        ist_computer: z.boolean().optional(),
        nutzungsdauer_jahre: z
          .int()
          .positive()
          .optional()
          .describe(
            `Über ${GWG_NETTO_CENT / 100} € netto erforderlich, außer bei ist_computer=true. Ganze Jahre erfragen.`,
          ),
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
      z.strictObject({ ...travelBase, firmenwagen: z.literal(true) }),
      z.strictObject({ ...travelBase, firmenwagen: z.literal(false).optional(), ...travelMileage }),
      z.strictObject({ ...travelBase, firmenwagen: z.literal(false).optional(), ...travelFare }),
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
  entry(
    "kap.bescheinigung",
    z
      .strictObject({
        institut_label: noIdentifierText(999).describe(
          "Name von Bank oder Broker laut Jahressteuerbescheinigung (keine IBAN oder Kontonummer)",
        ),
        ertraege_cent: cent.describe(
          "Höhe der Kapitalerträge laut Steuerbescheinigung (nach Verlustverrechnung der Bank, vor Sparer-Pauschbetrag), 0 bei reinem Verlust",
        ),
        aktien_gewinn_cent: cent.describe("Darin enthaltene Gewinne aus Aktienveräußerungen"),
        verlustbescheinigung_aktien_cent: cent.describe(
          "Nicht ausgeglichene Verluste aus Aktienveräußerungen, nur laut Verlustbescheinigung (§ 43a Abs. 3 S. 4 EStG), sonst 0",
        ),
        verlustbescheinigung_sonst_cent: cent.describe(
          "Nicht ausgeglichene Verluste ohne Aktienverluste, nur laut Verlustbescheinigung (§ 43a Abs. 3 S. 4 EStG), sonst 0",
        ),
        sparer_pb_cent: cent.describe("In Anspruch genommener Sparer-Pauschbetrag (Freistellungsauftrag)"),
        kapest_cent: cent.describe("Einbehaltene Kapitalertragsteuer"),
        soli_cent: cent.describe("Einbehaltener Solidaritätszuschlag"),
        kist_cent: cent.describe("Einbehaltene Kirchensteuer zur Kapitalertragsteuer"),
        ausl_st_angerechnet_cent: cent.optional().describe("Bereits angerechnete ausländische Steuern"),
        ausl_st_offen_cent: signedCent
          .optional()
          .describe("Anrechenbare, noch nicht angerechnete ausländische Steuern (auch negative Korrektur möglich)"),
      })
      .refine((kap) => kap.aktien_gewinn_cent <= kap.ertraege_cent, {
        message: "aktien_gewinn_cent must not exceed ertraege_cent",
        path: ["aktien_gewinn_cent"],
      }),
  ),
  entry(
    "kap.ohne_abzug",
    z
      .strictObject({
        quelle_label: noIdentifierText(999).describe(
          "Name von Bank, Broker oder Plattform ohne deutschen Steuerabzug (keine IBAN oder Kontonummer)",
        ),
        inland: z
          .boolean()
          .describe("true = inländische Quelle ohne Steuerabzug, false = ausländische Quelle (z. B. Revolut, Binance)"),
        ertraege_cent: cent.describe("Positive Kapitalerträge (Zinsen, Dividenden, Gewinne) vor Abzug von Verlusten"),
        aktien_gewinn_cent: cent.optional().describe("Darin enthaltene Gewinne aus Aktienveräußerungen"),
        verlust_sonst_cent: cent.optional().describe("Verluste ohne Aktienverluste"),
        verlust_aktien_cent: cent.optional().describe("Verluste aus Aktienveräußerungen"),
        ausl_st_offen_cent: signedCent
          .optional()
          .describe(
            "Anrechenbare, noch nicht angerechnete ausländische Quellensteuer (auch negative Korrektur möglich)",
          ),
      })
      .refine((kap) => (kap.aktien_gewinn_cent ?? 0) <= kap.ertraege_cent, {
        message: "aktien_gewinn_cent must not exceed ertraege_cent",
        path: ["aktien_gewinn_cent"],
      }),
  ),
  entry(
    "so.veraeusserung",
    z
      .strictObject({
        asset: xmlText(999).describe("Kryptowert, z. B. BTC"),
        plattform: noIdentifierText(999).describe(
          "Name der Börse oder des Anbieters, z. B. Binance, Kraken oder Ledger – keine Wallet-Adresse oder Kontokennung",
        ),
        angeschafft_am: z.iso.date().describe("Anschaffungstag (JJJJ-MM-TT), bei Rewards der Zuflusstag"),
        veraeussert_am: z.iso.date().describe("Tag des Verkaufs, Tauschs oder Bezahlens (JJJJ-MM-TT)"),
        erloes_cent: cent.describe("Veräußerungspreis bzw. Marktwert des erhaltenen Gegenwerts"),
        anschaffung_cent: cent.describe("Anschaffungskosten"),
        wk_cent: cent.describe("Werbungskosten (Transaktionsgebühren)"),
      })
      .refine((sale) => sale.angeschafft_am <= sale.veraeussert_am, {
        message: "veraeussert_am must not be before angeschafft_am",
        path: ["veraeussert_am"],
      })
      // WHY: §§ 187 Abs. 1, 188 Abs. 2 und 3 BGB: the year ends on the same date (Feb 29 → Feb 28), later sales are not taxable
      .refine((sale) => !isAfter(parseISO(sale.veraeussert_am), addYears(parseISO(sale.angeschafft_am), 1)), {
        message: "holding period exceeds one year",
        path: ["angeschafft_am"],
      }),
  ),
  entry(
    "so.leistung",
    z.strictObject({
      betrag_cent: cent.describe("Marktwert der zugeflossenen Kryptowerte am Zuflusstag"),
      art: z.enum(["staking", "lending", "airdrop", "sonstige"]),
      wk_cent: cent.optional().describe("Werbungskosten zu dieser Leistung"),
    }),
  ),
  entry(
    "sa.kirchensteuer",
    z.strictObject({
      betrag_cent: cent.describe(
        "Kirchensteuer außerhalb der Lohnsteuerbescheinigung, ohne Kirchensteuer zur Abgeltungsteuer",
      ),
      richtung: z.enum(["gezahlt", "erstattet"]).describe("Zahlung oder Erstattung im Steuerjahr"),
    }),
  ),
  entry(
    "sa.spende",
    z.strictObject({
      betrag_cent: cent.describe("Inländische Zuwendung laut Bestätigung oder vereinfachtem Nachweis"),
      empfaenger_art: z
        .enum(["gemeinnuetzig", "partei"])
        .describe("Steuerbegünstigte Organisation oder politische Partei"),
    }),
  ),
  entry(
    "vor.kv_meldung",
    z
      .strictObject({
        kv_basis_cent: cent.describe(
          "Gesamter Basisbeitrag zur gesetzlichen Krankenversicherung außerhalb der Lohnsteuerbescheinigung",
        ),
        ohne_krankengeld_cent: cent.optional().describe("Darin enthaltener Anteil ohne Anspruch auf Krankengeld"),
        pv_cent: cent.describe("Beitrag zur sozialen Pflegeversicherung außerhalb der Lohnsteuerbescheinigung"),
        erstattet_cent: cent.optional().describe("Erstattete Basisbeiträge zur Kranken- und Pflegeversicherung"),
        erstattet_mit_krankengeld_cent: cent
          .optional()
          .describe("In erstattet_cent enthaltene Krankenversicherungsbeiträge mit Anspruch auf Krankengeld"),
        zuschuss_cent: cent.optional().describe("Steuerfreie Zuschüsse außerhalb der Lohnsteuerbescheinigung"),
        wahl_cent: cent.optional().describe("Beiträge für Wahlleistungen und Zusatzversicherungen nach Erstattungen"),
      })
      .refine(({ kv_basis_cent, ohne_krankengeld_cent }) => (ohne_krankengeld_cent ?? 0) <= kv_basis_cent, {
        message: "ohne_krankengeld_cent must not exceed kv_basis_cent",
        path: ["ohne_krankengeld_cent"],
      })
      .refine(
        ({ erstattet_cent, erstattet_mit_krankengeld_cent }) =>
          (erstattet_mit_krankengeld_cent ?? 0) <= (erstattet_cent ?? 0),
        {
          message: "erstattet_mit_krankengeld_cent must not exceed erstattet_cent",
          path: ["erstattet_mit_krankengeld_cent"],
        },
      ),
  ),
  entry(
    "vor.versicherung",
    z.strictObject({
      betrag_cent: cent.describe("Im Steuerjahr gezahlter Versicherungsbeitrag"),
      art: z
        .enum(["bu", "unfall_haftpflicht_risiko"])
        .describe("Berufs-/Erwerbsunfähigkeit oder Unfall-, Haftpflicht- oder Risikoversicherung"),
    }),
  ),
  entry(
    "est1a.lohnersatz",
    z.strictObject({
      betrag_cent: cent.describe("Einkommensersatzleistung außerhalb der Lohnsteuerbescheinigung"),
      ausland: z.boolean().describe("Vergleichbare Leistung aus EU, EWR oder der Schweiz?"),
    }),
  ),
  entry("offen", z.strictObject({ betrag_cent: cent.optional() })),
]);

export type EntryInput = z.input<typeof EntrySchema>;
export type Entry = z.infer<typeof EntrySchema>;
