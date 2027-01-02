import { z } from "zod";

export const CERTIFICATE_MAX_BYTES = 256 * 1024;
// INVARIANT: ERiC accepts only printable ASCII PINs.
export const PIN_PATTERN = /^[\x20-\x7e]+$/;

// INVARIANT: validUntil uses ERiC's YYYYMMDDhhmmssZ format, which sorts like the timestamp.
export function isCertificateExpired(validUntil: string, now = new Date()): boolean {
  return validUntil <= `${now.toISOString().replace(/\D/g, "").slice(0, 14)}Z`;
}

export const CertificateSchema = z.object({
  id: z.string(),
  label: z.string().min(1).max(180),
  test: z.boolean(),
  validUntil: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type Certificate = z.infer<typeof CertificateSchema>;

export function isActiveCertificate(certificate: Pick<Certificate, "test" | "validUntil">, now: Date): boolean {
  return !certificate.test && Date.parse(certificate.validUntil) > now.getTime();
}

export const CertificateListSchema = z.object({ certificates: z.array(CertificateSchema) });

export const SubmitInputSchema = z.object({
  mode: z.enum(["sende_test", "sende"]),
  certificateId: z.string().min(1).max(64),
  pin: z.string().regex(PIN_PATTERN),
  confirmed: z.literal(true),
  eingabenSha256: z.hash("sha256"),
});
export type SubmitInput = z.infer<typeof SubmitInputSchema>;

export function testTransmissionHint(stale: boolean): string {
  return stale
    ? "Testübermittlung für einen früheren Stand. Noch nicht abgegeben."
    : "Testübermittlung erfolgreich. Noch nicht abgegeben.";
}

// INVARIANT: native ERiC codes are non-negative.
export const UNCONFIRMED_ERIC_CODE = -1;
export const USER_NOT_RECEIVED_ERIC_CODE = -2;
export const USER_CONFIRMED_ERIC_CODE = -3;

export const ResolveTransmissionInputSchema = z.object({
  submissionId: z.string().min(1).max(64),
  received: z.boolean(),
});
export type ResolveTransmissionInput = z.infer<typeof ResolveTransmissionInputSchema>;
