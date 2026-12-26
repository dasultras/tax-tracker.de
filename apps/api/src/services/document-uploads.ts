import { parseEnv } from "@tax-tracker/shared/env";
import { randomBytes } from "node:crypto";
import { TaxYearError } from "./tax-years";

export const publicOrigin = new URL(parseEnv(process.env).WEB_ORIGIN).origin;
export const documentsPath = "/api/v1/documents";
export const uploadPath = "/upload";
export const uploadEndpoint = `${publicOrigin}${documentsPath}${uploadPath}`;
const pending = new Map<string, { userId: string; via: string; expires: number }>();

export function createUploadUrl(userId: string, via: string): string {
  const now = Date.now();
  let count = 0;
  for (const [key, grant] of pending) {
    if (grant.expires <= now) pending.delete(key);
    else if (grant.userId === userId) count++;
  }
  if (count >= 10) throw new TaxYearError(409, "Zu viele offene Uploads. Versuch es in fünf Minuten erneut.");
  const token = randomBytes(32).toString("base64url");
  pending.set(`Bearer ${token}`, { userId, via, expires: now + 5 * 60_000 });
  return `${uploadEndpoint}#${token}`;
}

export function takeUpload(authorization: string | null) {
  if (!authorization) return;
  const grant = pending.get(authorization);
  pending.delete(authorization);
  if (grant && grant.expires > Date.now()) return grant;
}
