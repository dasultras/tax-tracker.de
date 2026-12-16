import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { EntrySchema, HERKUNFT, type Entry } from "./entry";
import { AusnahmeSchema, TagesregelSchema } from "./kalender";
import { ISO_8859_15, xmlText } from "./xml-text";

const supportedYears = [...supportedTaxYearSchema.values].toSorted((a, b) => a - b);
const minYear = supportedYears[0]!;
const maxYear = supportedYears.at(-1)!;

const jahr = supportedTaxYearSchema.describe(`Steuerjahr als Zahl (${minYear} bis ${maxYear})`);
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
  const { $schema: _dialect, ...schema } = z.toJSONSchema(option.shape.payload, { io: "input" });
  return {
    datumRequired: !option.shape.datum.isOptional(),
    payloadSchema: cleanMcpJsonSchema(schema),
  };
}

const entryFields = {
  jahr,
  kind: entryKind.describe("Eintragsart; payload-Schema vorab mit get_entry_schema(kind) abrufen"),
  titel: xmlText(999).describe(
    "Kurze sachliche Bezeichnung für Einzelzeilen (ohne sensible Klardaten, Partei- oder Krankheitsnamen)",
  ),
  datum: z.iso.date().optional().describe("Datum als JJJJ-MM-TT (bei n.arbeitsmittel als Kaufdatum erforderlich)"),
  payload: z
    .looseObject({})
    .describe("Felder zur gewählten Eintragsart (Geldbeträge in Cent). Vorab mit get_entry_schema(kind) abrufen."),
  herkunft: z
    .enum(HERKUNFT)
    .describe("beleg = aus einem Beleg, nutzer = Nutzerangabe, geschaetzt = als Schätzung bestätigt"),
  document_id: z.string().min(1).optional().describe("ID eines vorhandenen Belegs aus list_documents"),
  idempotency_key: z
    .string()
    .min(1)
    .optional()
    .describe("Beim Wiederholen desselben Aufrufs denselben Schlüssel verwenden"),
};

export const mcpYearInput = z.strictObject({ jahr });
export const mcpOptionalYearInput = z.strictObject({ jahr: jahr.optional() });
export const mcpEntrySchemaInput = z.strictObject({
  kind: entryKind.describe("Eintragsart, deren payload-Schema, Fachregeln und Normen-Links abgerufen werden sollen"),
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
    .describe("Beleg-ID aus list_documents; weglassen behält den bestehenden Beleg, null entfernt die Verknüpfung"),
  expected_updated_at: z.iso
    .datetime()
    .optional()
    .describe("updatedAt aus list_entries zur Erkennung paralleler Änderungen"),
});
export const mcpDeleteEntryInput = z.strictObject({ jahr, id });
export const mcpAddTagesregelInput = TagesregelSchema;
export const mcpAddAusnahmeInput = AusnahmeSchema;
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
        .describe("Festsetzung der Kirchensteuer auf Kapitalerträge (bei Sperrvermerk Pflicht, § 51a Abs. 2d EStG)"),
      verlustfeststellung: z
        .boolean()
        .optional()
        .describe("Antrag auf gesonderte Feststellung des verbleibenden Verlustvortrags (§ 10d Abs. 4 EStG)"),
    })
    .optional(),
  elstam_freibetrag: z
    .boolean()
    .optional()
    .describe("Lohnsteuer-Freibetrag in ELStAM (§ 39a EStG; kann Pflichtveranlagung nach § 46 Abs. 2 Nr. 4 auslösen)"),
  belege_nachgereicht: z.boolean().optional().describe("Hinweis, dass Belege gesondert nachgereicht werden"),
  kap: z
    .strictObject({
      guenstiger: z
        .boolean()
        .optional()
        .describe(
          "Günstigerprüfung für sämtliche Kapitalerträge (§ 32d Abs. 6 EStG; relevant bei Grenzsteuersatz unter 25 %)",
        ),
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
          "Genutzter Sparer-Pauschbetrag für nicht erklärte Kapitalerträge in Cent (bei guenstiger: true null)",
        ),
    })
    .optional(),
  verlust: z
    .strictObject({
      vortrag_festgestellt: z
        .boolean()
        .optional()
        .describe("Verbleibender Verlustvortrag zum 31.12. des Vorjahres festgestellt (§ 56 S. 2 EStDV -> Pflicht)"),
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
});

const promptYears = supportedYears.map(String) as [string, ...string[]];
const promptJahr = z.enum(promptYears).describe(`Steuerjahr (${minYear} bis ${maxYear})`);
export const mcpPromptYearArgs = z.strictObject({ jahr: promptJahr });
export const mcpPromptEntryArgs = z.strictObject({
  jahr: promptJahr.optional(),
  thema: z.string().optional().describe("Kurzes Stichwort, z. B. Arbeitsmittel, LStB, Krypto, Spende"),
});
