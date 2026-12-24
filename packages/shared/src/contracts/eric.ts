import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { CERTIFICATE_MAX_BYTES, PIN_PATTERN } from "./certificate";

const cString = z.string().refine((value) => !value.includes("\0"));
const xml = { xml: cString, datenartVersion: cString };
const credentials = {
  pin: z.string().regex(PIN_PATTERN),
  userId: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[\x20-\uFFFF]+$/),
};
// WHY: seal() prepends version, IV and auth tag to the PFX.
const SEALED_HEADER_BYTES = 29;
const base64 = (maxBytes: number) =>
  z
    .string()
    .min(4)
    .max(Math.ceil(maxBytes / 3) * 4)
    .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);

const sealedCredentials = { ...credentials, pfxEncBase64: base64(CERTIFICATE_MAX_BYTES + SEALED_HEADER_BYTES) };

export const ValidateRequestSchema = z.object({
  ...xml,
  preview: z.boolean().optional(),
  pruefeHinweise: z.boolean().optional(),
});
export type ValidateRequest = z.infer<typeof ValidateRequestSchema>;

export const SubmitRequestSchema = z.object({
  ...xml,
  ...sealedCredentials,
  fussText: cString.optional(),
});
export type SubmitRequest = z.infer<typeof SubmitRequestSchema>;

const EricMeldungSchema = z.object({
  art: z.enum(["fehler", "hinweis"]),
  feldidentifikator: z.string().optional(),
  feldkennung: z.string().optional(),
  vordruckZeilennummer: z.string().optional(),
  fehlerId: z.string().optional(),
  text: z.string(),
});
export type EricMeldung = z.infer<typeof EricMeldungSchema>;

export const ValidateResponseSchema = z.object({
  code: z.number().refine(Number.isInteger),
  fehler: z.array(EricMeldungSchema),
  hinweise: z.array(EricMeldungSchema),
  pdfBase64: z.string().optional(),
});
const diagnostics = { codeName: z.string(), valid: z.boolean() };
const ValidationReportSchema = ValidateResponseSchema.extend(diagnostics);
export type ValidationReport = z.infer<typeof ValidationReportSchema>;

// INVARIANT: malformed metadata must not invalidate an accepted transmission.
const token = z
  .string()
  .regex(/^[A-Za-z0-9-]{1,64}$/)
  .optional()
  .catch(undefined);
// INVARIANT: never pass on ndhXml or fehlertextTH, they can carry the Ordnungsbegriff.
export const SubmitResponseSchema = ValidateResponseSchema.extend({
  code: ValidateResponseSchema.shape.code.nonnegative(),
  telenummer: token,
  transferticket: token,
  returncodeTH: token,
});
const SubmissionReportSchema = SubmitResponseSchema.extend(diagnostics);
export type SubmissionReport = z.infer<typeof SubmissionReportSchema>;

export const SealRequestSchema = z.object({ ...credentials, pfxBase64: base64(CERTIFICATE_MAX_BYTES) });
export type SealRequest = z.infer<typeof SealRequestSchema>;
export const SealResponseSchema = z.object({
  pfxEncBase64: z.string(),
  test: z.boolean(),
  validUntil: z.string().regex(/^\d{14}Z$/),
});
export type SealResponse = z.infer<typeof SealResponseSchema>;

export const CertificateErrorSchema = z.object({
  error: z.enum(["Invalid request", "Invalid certificate or PIN", "Unsupported certificate", "Certificate expired"]),
});
export type CertificateError = z.infer<typeof CertificateErrorSchema>;
export const StorageErrorSchema = z.object({ error: z.literal("Certificate storage is not configured") });
export type StorageError = z.infer<typeof StorageErrorSchema>;

export const BelegFreischaltungRequestSchema = z.object({
  ...sealedCredentials,
  herstellerId: z.string().regex(/^\d{5}$/),
  test: z.boolean(),
});
export type BelegFreischaltungRequest = z.infer<typeof BelegFreischaltungRequestSchema>;
export const BelegAbrufRequestSchema = BelegFreischaltungRequestSchema.extend({
  idnr: z.string().regex(/^\d{11}$/),
  jahr: supportedTaxYearSchema,
});
export type BelegAbrufRequest = z.infer<typeof BelegAbrufRequestSchema>;
const BelegFehlerSchema = z.object({
  status: z.literal("fehler"),
  code: z.int().nonnegative(),
  returncodes: z.array(z.string().regex(/^\d{9}$/)),
});
export type BelegFehler = z.infer<typeof BelegFehlerSchema>;
export const BelegFreischaltungResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok") }),
  BelegFehlerSchema,
]);
export type BelegFreischaltungResponse = z.infer<typeof BelegFreischaltungResponseSchema>;
export const BelegAbrufResponseSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    belege: z.array(z.object({ id: z.string().min(1), belegart: z.string().min(1), xml: z.string().nullable() })),
  }),
  BelegFehlerSchema,
]);
export type BelegAbrufResponse = z.infer<typeof BelegAbrufResponseSchema>;

const ValueCheckSchema = z.object({ kind: z.enum(["idnr", "iban", "bic", "bufa"]), value: cString });
export type EricCheckKind = z.infer<typeof ValueCheckSchema>["kind"];
const SteuernummerCheckSchema = z.object({
  kind: z.literal("steuernummer"),
  steuernummerBescheid: cString,
  landesNr: cString,
  bufaNr: cString,
});
export type SteuernummerCheck = z.infer<typeof SteuernummerCheckSchema>;
export const CheckRequestSchema = z.discriminatedUnion("kind", [ValueCheckSchema, SteuernummerCheckSchema]);
export type CheckRequest = z.infer<typeof CheckRequestSchema>;
export const CheckResponseSchema = z.object({ ok: z.boolean() });
export type CheckResponse = z.infer<typeof CheckResponseSchema>;
export const SteuernummerResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), stnr13: z.string() }),
  z.object({ ok: z.literal(false) }),
]);
export type SteuernummerResponse = z.infer<typeof SteuernummerResponseSchema>;

export const FinanzaemterQuerySchema = z.object({
  land: z
    .string()
    .regex(/^\d{2}$/)
    .optional(),
});
export type FinanzaemterQuery = z.infer<typeof FinanzaemterQuerySchema>;
const LandnummerSchema = z.object({ landNr: z.string(), name: z.string() });
export type Landnummer = z.infer<typeof LandnummerSchema>;
const FinanzamtSchema = z.object({ bufaNr: z.string(), name: z.string() });
export type Finanzamt = z.infer<typeof FinanzamtSchema>;
export const LandnummernResponseSchema = z.object({ landnummern: z.array(LandnummerSchema) });
export type LandnummernResponse = z.infer<typeof LandnummernResponseSchema>;
export const FinanzaemterResponseSchema = z.object({ finanzaemter: z.array(FinanzamtSchema) });
export type FinanzaemterResponse = z.infer<typeof FinanzaemterResponseSchema>;
