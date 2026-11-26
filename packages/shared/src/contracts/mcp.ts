import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { EntrySchema, HERKUNFT } from "./entry";
import { xmlText } from "./xml-text";

const supportedYears = [...supportedTaxYearSchema.values].toSorted((a, b) => a - b);
const minYear = supportedYears[0]!;
const maxYear = supportedYears.at(-1)!;

const jahr = supportedTaxYearSchema.describe(`Steuerjahr als Zahl (${minYear} bis ${maxYear})`);
const id = z.string().min(1).describe("ID aus list_entries");
const kind = z.enum(EntrySchema.options.map((option) => option.shape.kind.value));
const entryFields = {
  jahr,
  kind,
  titel: xmlText(999),
  datum: z.iso.date().optional(),
  payload: z.looseObject({}).meta({
    description: "Felder zur gewählten Eintragsart. Geldbeträge in Cent.",
    anyOf: EntrySchema.options.map(({ shape }) => {
      const { $schema: _dialect, ...schema } = z.toJSONSchema(shape.payload, { io: "input" });
      return { ...schema, title: shape.kind.value };
    }),
  }),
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
export const mcpListEntriesInput = z.strictObject({ jahr, kind: kind.optional() });
export const mcpAddEntryInput = z.strictObject(entryFields);
export const mcpUpdateEntryInput = z.strictObject({ ...entryFields, id });
export const mcpDeleteEntryInput = z.strictObject({ jahr, id });
