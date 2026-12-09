import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { EntrySchema, HERKUNFT } from "./entry";
import { AusnahmeSchema, TagesregelSchema } from "./kalender";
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
      spar_zulage: z.boolean().optional(),
      kist_kap: z.boolean().optional(),
      verlustfeststellung: z.boolean().optional(),
    })
    .optional(),
  elstam_freibetrag: z.boolean().optional(),
  belege_nachgereicht: z.boolean().optional(),
  kap: z
    .strictObject({
      guenstiger: z.boolean().optional(),
      ueberpruefung: z.boolean().optional(),
      sparer_pb_nicht_erklaert_cent: z.int().nonnegative().nullable().optional(),
    })
    .optional(),
  verlust: z
    .strictObject({
      vortrag_festgestellt: z.boolean().optional(),
      verzicht_ruecktrag_gesamt: z.boolean().optional(),
      verzicht_ruecktrag_so22: z.boolean().optional(),
      verzicht_ruecktrag_so23: z.boolean().optional(),
    })
    .optional(),
});
