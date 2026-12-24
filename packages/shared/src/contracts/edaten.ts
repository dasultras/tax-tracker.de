import { z } from "zod";
import { SubmitInputSchema } from "./certificate";

export const EdatenZugangSchema = SubmitInputSchema.pick({ certificateId: true, pin: true });
export type EdatenZugang = z.infer<typeof EdatenZugangSchema>;

const EDATEN_KINDS = ["lstb", "vor.kv_meldung", "est1a.lohnersatz"] as const;
export type EdatenKind = (typeof EDATEN_KINDS)[number];

export const EdatenImportSchema = z.object({
  vorhandeneIds: z.array(z.string()),
  belege: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        titel: z.string(),
        entry: z.object({ kind: z.enum(EDATEN_KINDS), payload: z.looseObject({}) }),
        ersetzt: z.object({ id: z.string().min(1), updatedAt: z.iso.datetime() }).optional(),
      }),
    )
    .min(1),
});
export type EdatenImport = z.infer<typeof EdatenImportSchema>;
