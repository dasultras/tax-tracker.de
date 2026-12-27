import { z } from "zod";
import { EntrySchema } from "./entry";

export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
// UPSTREAM: Safari converts HEIC to the first writable image format, and PNG can exceed the upload limit.
export const DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const DocumentKlasseSchema = z.enum(["B", "C"]);
export type DocumentKlasse = z.infer<typeof DocumentKlasseSchema>;

const LinkedEntrySchema = z.object({
  id: z.string(),
  taxYearId: z.string(),
  jahr: z.number().int(),
  kind: z.enum(EntrySchema.options.map(({ shape }) => shape.kind.value)),
  titel: z.string(),
  datum: z.iso.date().nullable(),
});

export const DocumentMetadataSchema = z.object({
  id: z.string(),
  filename: z.string().min(1).max(180),
  mime: z.enum(DOCUMENT_MIME_TYPES),
  size: z.number().int().min(1).max(DOCUMENT_MAX_BYTES),
  klasse: DocumentKlasseSchema,
  sha256: z.hex().length(64),
  via: z.string(),
  createdAt: z.iso.datetime(),
});

export const DocumentUploadResponseSchema = z.object({
  duplicate: z.boolean(),
  document: DocumentMetadataSchema,
  linkedEntries: z.array(LinkedEntrySchema),
});
export type DocumentUploadResponse = z.infer<typeof DocumentUploadResponseSchema>;

export const DocumentListSchema = z.object({
  documents: z.array(
    DocumentMetadataSchema.extend({
      linkedEntries: z.array(LinkedEntrySchema),
      linkedSubmission: z.boolean(),
    }),
  ),
});
export type DocumentList = z.infer<typeof DocumentListSchema>;
