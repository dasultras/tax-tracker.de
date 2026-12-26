import {
  CERTIFICATE_MAX_BYTES,
  CertificateSchema,
  isActiveCertificate,
  isCertificateExpired,
  PIN_PATTERN,
} from "@tax-tracker/shared/contracts/certificate";
import { certificates } from "@tax-tracker/shared/db/schema";
import { database } from "../db";
import { sanitizeFilename } from "./documents";
import { requireEricNotice } from "./eric-notice";
import { sealCertificate } from "./eric";
import { TaxYearError } from "./tax-years";

type CertificateRow = typeof certificates.$inferSelect;

function isoExpiry(validUntil: string) {
  return validUntil.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
}

function metadata({ id, label, test, validUntil, createdAt }: CertificateRow) {
  return CertificateSchema.parse({
    id,
    label,
    test,
    validUntil: isoExpiry(validUntil),
    createdAt: createdAt.toISOString(),
  });
}

export function listCertificates(userId: string) {
  return database.query.certificates
    .findMany({
      where: (row, { eq }) => eq(row.userId, userId),
      orderBy: (row, { desc }) => [desc(row.createdAt), desc(row.id)],
    })
    .sync()
    .map(metadata);
}

export function hasActiveCertificate(userId: string): boolean {
  const now = new Date();
  return database.query.certificates
    .findMany({
      columns: { test: true, validUntil: true },
      where: (row, { eq }) => eq(row.userId, userId),
    })
    .sync()
    .some(({ test, validUntil }) => isActiveCertificate({ test, validUntil: isoExpiry(validUntil) }, now));
}

function ownedCertificate(userId: string, id: string): CertificateRow {
  const row = database.query.certificates.findFirst({ where: (certificate, { eq }) => eq(certificate.id, id) }).sync();
  if (!row) throw new TaxYearError(404, "Zertifikat nicht gefunden.");
  if (row.userId !== userId) throw new TaxYearError(403, "Dieses Zertifikat gehört dir nicht.");
  return row;
}

export function usableCertificate(userId: string, id: string): CertificateRow {
  const certificate = ownedCertificate(userId, id);
  if (isCertificateExpired(certificate.validUntil)) throw new TaxYearError(422, "Das Zertifikat ist abgelaufen.");
  return certificate;
}

export async function uploadCertificate(userId: string, file: File | undefined, pin: string, label?: string) {
  requireEricNotice(userId);
  if (!file || file.size === 0 || file.size > CERTIFICATE_MAX_BYTES)
    throw new TaxYearError(422, "Wähle eine Zertifikatsdatei (.pfx) mit höchstens 256 KiB.");
  if (!PIN_PATTERN.test(pin))
    throw new TaxYearError(422, "Gib das Passwort ein, das du bei Mein ELSTER vergeben hast.");
  const pfx = Buffer.from(await file.arrayBuffer());
  try {
    const { pfxEnc, test, validUntil } = await sealCertificate({ pfxBase64: pfx.toString("base64"), pin, userId });
    const row = database
      .insert(certificates)
      .values({
        userId,
        label: sanitizeFilename(label?.trim() || file.name, "ELSTER-Zertifikat"),
        test,
        validUntil,
        pfxEnc,
      })
      .returning()
      .get();
    return metadata(row);
  } finally {
    pfx.fill(0);
  }
}

export function deleteCertificate(userId: string, id: string): void {
  ownedCertificate(userId, id);
  database.$client.run("delete from certificates where id = ? and user_id = ?", [id, userId]);
}
