import {
  BelegAbrufResponseSchema,
  BelegFreischaltungResponseSchema,
  CertificateErrorSchema,
  CheckResponseSchema,
  FinanzaemterResponseSchema,
  LandnummernResponseSchema,
  SealResponseSchema,
  SteuernummerResponseSchema,
  StorageErrorSchema,
  SubmitResponseSchema,
  ValidateResponseSchema,
  type BelegAbrufRequest,
  type BelegFreischaltungRequest,
  type CertificateError,
  type CheckRequest,
  type EricCheckKind,
  type Finanzamt,
  type FinanzaemterQuery,
  type Landnummer,
  type SealRequest,
  type SteuernummerCheck,
  type SubmitRequest,
  type ValidateRequest,
} from "@tax-tracker/shared/contracts/eric";
import { parseEnv } from "@tax-tracker/shared/env";
import { TaxYearError } from "./tax-years";

export type { EricCheckKind, EricMeldung } from "@tax-tracker/shared/contracts/eric";
export type FinanzamtMitLand = Finanzamt & { land: string };
type Fetcher = (request: Request) => Promise<Response>;

const { ERIC_URL } = parseEnv(process.env);
let fetcher: Fetcher = fetch;
let allFinanzaemter: Promise<FinanzamtMitLand[]> | undefined;

// WHY: unit tests run without the native ERiC process
export function setEricFetcher(next: Fetcher): void {
  fetcher = next;
  allFinanzaemter = undefined;
}

async function request(path: string, body?: object): Promise<Response> {
  const init = body && {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
  return fetcher(new Request(new URL(path, ERIC_URL).href, init));
}

async function json(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`ERiC service responded with ${response.status}`);
  return response.json().catch(() => {
    throw unexpected();
  });
}

function unexpected(): Error {
  return new Error("Unexpected ERiC service response");
}

export async function checkValue(kind: EricCheckKind, value: string): Promise<boolean> {
  const response = await request("/checks", { kind, value } satisfies CheckRequest);
  const result = CheckResponseSchema.safeParse(await json(response));
  if (!result.success) throw unexpected();
  return result.data.ok;
}

export async function makeStnr13(input: Omit<SteuernummerCheck, "kind">): Promise<string | null> {
  const response = await request("/checks", { kind: "steuernummer", ...input } satisfies SteuernummerCheck);
  const result = SteuernummerResponseSchema.safeParse(await json(response));
  if (!result.success) throw unexpected();
  return result.data.ok ? result.data.stnr13 : null;
}

export async function listLandnummern(): Promise<Landnummer[]> {
  const result = LandnummernResponseSchema.safeParse(await json(await request("/finanzaemter")));
  if (!result.success) throw unexpected();
  return result.data.landnummern;
}

export async function listFinanzaemter(land: string): Promise<Finanzamt[] | null> {
  const response = await request(`/finanzaemter?${new URLSearchParams({ land } satisfies FinanzaemterQuery)}`);
  if (response.status === 404) return null;
  const result = FinanzaemterResponseSchema.safeParse(await json(response));
  if (!result.success) throw unexpected();
  return result.data.finanzaemter;
}

async function loadAllFinanzaemter(): Promise<FinanzamtMitLand[]> {
  const lists = await Promise.all(
    (await listLandnummern()).map(async ({ landNr, name }) => {
      const finanzaemter = await listFinanzaemter(landNr);
      if (!finanzaemter) throw unexpected();
      return finanzaemter.map((finanzamt) => ({ ...finanzamt, land: name }));
    }),
  );
  return lists.flat();
}

// PERF: the office list only changes with an ERiC release, so one fan-out per process is enough
export function listAllFinanzaemter(): Promise<FinanzamtMitLand[]> {
  allFinanzaemter ??= loadAllFinanzaemter().catch((error: unknown) => {
    allFinanzaemter = undefined;
    throw error;
  });
  return allFinanzaemter;
}

export async function validateXml(input: ValidateRequest) {
  const result = ValidateResponseSchema.safeParse(await json(await request("/validate", input)));
  if (!result.success) throw unexpected();
  return result.data;
}

const CERTIFICATE_ERRORS: Record<CertificateError["error"], string> = {
  "Invalid request": "Das Zertifikat konnte nicht gelesen werden.",
  "Invalid certificate or PIN": "Zertifikat oder Passwort stimmt nicht.",
  "Unsupported certificate":
    "Lade ein persönliches Software-Zertifikat hoch. Organisationszertifikate werden nicht unterstützt.",
  "Certificate expired": "Das Zertifikat ist abgelaufen.",
};

function unexpectedCertificateResponse(): TaxYearError {
  return new TaxYearError(502, "Der ELSTER-Dienst hat unerwartet geantwortet.");
}

async function certificateRequest(path: string, body: object): Promise<unknown> {
  let response: Response;
  try {
    response = await request(path, body);
  } catch {
    throw new TaxYearError(502, "ELSTER ist gerade nicht erreichbar. Versuch es später erneut.");
  }
  const result: unknown = await response.json().catch(() => null);
  if (response.ok) return result;
  if (response.status === 503 && StorageErrorSchema.safeParse(result).success)
    throw new TaxYearError(503, "Die Zertifikatsablage ist noch nicht eingerichtet.");
  if (response.status === 422) {
    const error = CertificateErrorSchema.safeParse(result);
    if (error.success) throw new TaxYearError(422, CERTIFICATE_ERRORS[error.data.error]);
  }
  throw unexpectedCertificateResponse();
}

export async function sealCertificate(input: SealRequest) {
  const result = SealResponseSchema.safeParse(await certificateRequest("/certificates/seal", input));
  if (!result.success) throw unexpectedCertificateResponse();
  const { pfxEncBase64, test, validUntil } = result.data;
  return { pfxEnc: Buffer.from(pfxEncBase64, "base64"), test, validUntil };
}

export async function submitXml(input: SubmitRequest) {
  const result = SubmitResponseSchema.safeParse(await certificateRequest("/submit", input));
  if (!result.success) throw unexpectedCertificateResponse();
  return result.data;
}

export async function activateBelege(input: BelegFreischaltungRequest) {
  const result = BelegFreischaltungResponseSchema.safeParse(await certificateRequest("/belege/freischalten", input));
  if (!result.success) throw unexpectedCertificateResponse();
  return result.data;
}

export async function fetchBelege(input: BelegAbrufRequest) {
  const result = BelegAbrufResponseSchema.safeParse(await certificateRequest("/belege/abrufen", input));
  if (!result.success) throw unexpectedCertificateResponse();
  return result.data;
}
