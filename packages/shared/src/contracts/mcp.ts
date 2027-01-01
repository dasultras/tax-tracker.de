import { z } from "zod";
import { SUPPORTED_TAX_YEARS, supportedTaxYearSchema } from "../steuer/jahreswerte";
import { EntrySchema, HERKUNFT_EINGABE, travelFields, type Entry } from "./entry";
import { AusnahmeSchema, TagesregelSchema } from "./kalender";
import { yearFields } from "./tax-year";
import { ISO_8859_15, xmlText } from "./xml-text";

export const TAX_YEAR_RANGE = `${SUPPORTED_TAX_YEARS[0]} bis ${SUPPORTED_TAX_YEARS.at(-1)}`;

const jahr = supportedTaxYearSchema.describe(`Steuerjahr als Zahl (${TAX_YEAR_RANGE})`);
const id = z.string().min(1).describe("ID aus list_entries");
const entryKind = z.enum(EntrySchema.options.map((option) => option.shape.kind.value));
const entryOptions = new Map<Entry["kind"], (typeof EntrySchema.options)[number]>(
  EntrySchema.options.map((option) => [option.shape.kind.value, option]),
);

function cleanJsonSchemaNode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cleanJsonSchemaNode);
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  const isDateLike = record.format === "date" || record.format === "date-time";
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    if (key === "maximum" && child === Number.MAX_SAFE_INTEGER) continue;
    if (key === "minimum" && child === Number.MIN_SAFE_INTEGER) continue;
    if (key === "pattern" && typeof child === "string" && (child === ISO_8859_15.source || isDateLike)) continue;
    result[key] = cleanJsonSchemaNode(child);
  }
  return result;
}

export function cleanMcpJsonSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return cleanJsonSchemaNode(schema) as Record<string, unknown>;
}

export function entryPayloadSchema(kind: Entry["kind"]) {
  const option = entryOptions.get(kind);
  if (!option) throw new Error(`Unknown entry kind: ${kind}`);
  const fields = kind === "n.reise" ? travelFields : option.shape.payload;
  const { $schema: _dialect, ...schema } = z.toJSONSchema(fields, { io: "input" });
  return {
    datumRequired: !option.shape.datum.isOptional(),
    payloadSchema: cleanMcpJsonSchema(schema),
  };
}

const documentHint = "Beleg-ID aus list_documents nur nach Bestätigung. Dateinamen belegen keinen Inhalt.";
const entryFields = {
  jahr,
  kind: entryKind.describe("Eintragsart für get_entry_schema"),
  titel: xmlText(999).describe(
    "Kurze sachliche Bezeichnung für Einzelzeilen (ohne sensible Klardaten, Partei- oder Krankheitsnamen)",
  ),
  datum: z.iso
    .date()
    .optional()
    .describe("JJJJ-MM-TT. Unbekanntes Datum weglassen, bei n.arbeitsmittel Kaufdatum erfragen. Nie schätzen."),
  payload: z.looseObject({}).describe("Felder aus get_entry_schema(kind, jahr). Geldbeträge in ganzen Cent."),
  herkunft: z
    .enum(HERKUNFT_EINGABE)
    .describe(
      "beleg = abgelesen, auch ohne Upload oder document_id. nutzer = Nutzerangabe. geschaetzt = bestätigte Schätzung.",
    ),
  document_id: z.string().min(1).optional().describe(documentHint),
  idempotency_key: z
    .string()
    .min(1)
    .optional()
    .describe("Beim Wiederholen desselben Aufrufs denselben Schlüssel verwenden"),
};

export const mcpYearInput = z.strictObject({ jahr });
export const mcpCalendarInput = mcpYearInput.extend({
  monat: z.int().min(1).max(12).optional().describe("Startmonat der Karte. Die Antwort umfasst immer das ganze Jahr."),
});
export const mcpOptionalYearInput = z.strictObject({ jahr: jahr.optional() });
export const mcpEntrySchemaInput = z.strictObject({
  kind: entryKind.describe("Eintragsart für das payload-Schema"),
  jahr: jahr.optional(),
});
export const mcpListEntriesInput = z.strictObject({ jahr, kind: entryKind.optional() });
export const mcpAddEntryInput = z.strictObject(entryFields);
export const mcpUpdateEntryInput = z.strictObject({
  ...entryFields,
  id,
  document_id: z
    .string()
    .min(1)
    .nullable()
    .optional()
    .describe(`${documentHint} Weglassen behält die Verknüpfung, null entfernt sie.`),
  expected_updated_at: z.iso
    .datetime()
    .optional()
    .describe("updatedAt aus list_entries zur Erkennung paralleler Änderungen"),
});
export const mcpDeleteEntryInput = z.strictObject({
  jahr,
  id,
  expected_updated_at: mcpUpdateEntryInput.shape.expected_updated_at,
});
const staette_id = TagesregelSchema.shape.staette_id.describe("Bei Fahrt die ID aus get_profile_status übernehmen.");
export const mcpAddTagesregelInput = TagesregelSchema.safeExtend({ staette_id });
export const mcpAddAusnahmeInput = AusnahmeSchema.safeExtend({ staette_id });
export const mcpKalenderIdInput = z.strictObject({ id: z.string().min(1).describe("ID aus get_kalender") });
export const mcpUpdateYearAngabenInput = z.strictObject({
  jahr,
  beruf: xmlText(25).optional().describe("Ausgeübter Beruf (max. 25 Zeichen)"),
  antraege: z
    .strictObject({
      spar_zulage: z.boolean().optional().describe("Antrag auf Festsetzung der Arbeitnehmer-Sparzulage"),
      kist_kap: z
        .boolean()
        .optional()
        .describe("Festsetzung der Kirchensteuer auf Kapitalerträge (§ 51a Abs. 2d und 2e EStG)"),
      verlustfeststellung: z
        .boolean()
        .optional()
        .describe("Antrag auf gesonderte Feststellung des verbleibenden Verlustvortrags (§ 10d Abs. 4 EStG)"),
    })
    .optional(),
  elstam_freibetrag: z
    .boolean()
    .nullable()
    .optional()
    .describe("Lohnsteuer-Freibetrag in ELStAM (§ 39a EStG). false für ausdrückliches Nein, null für wieder offen."),
  belege_nachgereicht: z.boolean().optional().describe("Hinweis, dass Belege gesondert nachgereicht werden"),
  kap: z
    .strictObject({
      guenstiger: z
        .boolean()
        .optional()
        .describe("Günstigerprüfung für sämtliche Kapitalerträge nur auf ausdrücklichen Antrag (§ 32d Abs. 6 EStG)"),
      ueberpruefung: z
        .boolean()
        .optional()
        .describe("Überprüfung des Steuereinbehalts (§ 32d Abs. 4 EStG; erfordert mindestens eine kap.bescheinigung)"),
      sparer_pb_nicht_erklaert_cent: z
        .int()
        .nonnegative()
        .nullable()
        .optional()
        .describe(
          "Genutzter Sparer-Pauschbetrag für nicht erklärte Kapitalerträge in Cent (bei guenstiger: true null). 0 für 0 €, null für „Trifft nicht zu“.",
        ),
    })
    .optional(),
  verlust: z
    .strictObject({
      vortrag_festgestellt: z
        .boolean()
        .nullable()
        .optional()
        .describe(
          "Verlustvortrag zum 31.12. des Vorjahres festgestellt. false für ausdrückliches Nein, null für wieder offen.",
        ),
      verzicht_ruecktrag_gesamt: z.boolean().optional().describe("Verzicht auf Verlustrücktrag (§ 10d Abs. 1 EStG)"),
      verzicht_ruecktrag_so22: z
        .boolean()
        .optional()
        .describe("Verzicht auf Verlustrücktrag bei Leistungen (§ 22 Nr. 3 EStG)"),
      verzicht_ruecktrag_so23: z
        .boolean()
        .optional()
        .describe("Verzicht auf Verlustrücktrag bei privaten Veräußerungsgeschäften (§ 23 EStG)"),
    })
    .optional(),
  zuruecknehmen: z
    .array(z.enum(yearFields))
    .min(1)
    .optional()
    .describe(
      'Antworten zurücknehmen und die Fragen wieder öffnen, z. B. ["kap.guenstiger"]. Feld nicht zugleich setzen.',
    ),
});

export type TaxYearAngabenPatch = Omit<z.infer<typeof mcpUpdateYearAngabenInput>, "jahr">;

const promptJahr = z.enum(SUPPORTED_TAX_YEARS.map(String)).describe(`Steuerjahr (${TAX_YEAR_RANGE})`);
export const mcpPromptYearArgs = z.strictObject({ jahr: promptJahr });
export const mcpPromptEntryArgs = z.strictObject({
  jahr: promptJahr.optional(),
  thema: z.string().optional().describe("Kurzes Stichwort, z. B. Arbeitsmittel, LStB, Krypto, Spende"),
});
