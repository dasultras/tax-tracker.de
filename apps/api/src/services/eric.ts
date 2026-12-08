import { parseEnv } from "@tax-tracker/shared/env";
import { TaxYearError } from "./tax-years";

export type EricCheckKind = "idnr" | "iban" | "bic" | "bufa";
export type Landnummer = { landNr: string; name: string };
export type Finanzamt = { bufaNr: string; name: string };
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNamedList<K extends string>(value: unknown, key: K): value is Array<Record<K | "name", string>> {
  return (
    Array.isArray(value) &&
    value.every((item) => isRecord(item) && typeof item[key] === "string" && typeof item.name === "string")
  );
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
  return response.json();
}

function unexpected(): Error {
  return new Error("Unexpected ERiC service response");
}

export async function checkValue(kind: EricCheckKind, value: string): Promise<boolean> {
  const body = await json(await request("/checks", { kind, value }));
  if (!isRecord(body) || typeof body.ok !== "boolean") throw unexpected();
  return body.ok;
}

export async function makeStnr13(input: {
  steuernummerBescheid: string;
  landesNr: string;
  bufaNr: string;
}): Promise<string | null> {
  const body = await json(await request("/checks", { kind: "steuernummer", ...input }));
  if (isRecord(body) && body.ok === true && typeof body.stnr13 === "string") return body.stnr13;
  if (isRecord(body) && body.ok === false) return null;
  throw unexpected();
}

export async function listLandnummern(): Promise<Landnummer[]> {
  const body = await json(await request("/finanzaemter"));
  if (!isRecord(body) || !isNamedList(body.landnummern, "landNr")) throw unexpected();
  return body.landnummern;
}

export async function listFinanzaemter(land: string): Promise<Finanzamt[] | null> {
  const response = await request(`/finanzaemter?${new URLSearchParams({ land })}`);
  if (response.status === 404) return null;
  const body = await json(response);
  if (!isRecord(body) || !isNamedList(body.finanzaemter, "bufaNr")) throw unexpected();
  return body.finanzaemter;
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

export type EricMeldung = {
  art: "fehler" | "hinweis";
  feldidentifikator?: string;
  feldkennung?: string;
  vordruckZeilennummer?: string;
  fehlerId?: string;
  text: string;
};

function isEricMeldung(value: unknown): value is EricMeldung {
  return (
    isRecord(value) &&
    (value.art === "fehler" || value.art === "hinweis") &&
    typeof value.text === "string" &&
    ["feldidentifikator", "feldkennung", "vordruckZeilennummer", "fehlerId"].every(
      (key) => value[key] === undefined || typeof value[key] === "string",
    )
  );
}

export async function validateXml(input: {
  xml: string;
  datenartVersion: string;
  preview: boolean;
  pruefeHinweise: boolean;
}) {
  const body = await json(await request("/validate", input));
  if (!isRecord(body)) throw unexpected();
  const { code, fehler, hinweise, pdfBase64 } = body;
  if (
    typeof code !== "number" ||
    !Number.isInteger(code) ||
    !Array.isArray(fehler) ||
    !fehler.every(isEricMeldung) ||
    !Array.isArray(hinweise) ||
    !hinweise.every(isEricMeldung) ||
    (pdfBase64 !== undefined && typeof pdfBase64 !== "string")
  )
    throw unexpected();
  return { code, fehler, hinweise, pdfBase64 };
}

const CERTIFICATE_ERRORS: Record<string, string> = {
  "Invalid request": "Das Zertifikat konnte nicht gelesen werden.",
  "Invalid certificate or PIN": "Zertifikat oder Passwort stimmt nicht.",
  "Unsupported certificate":
    "Lade ein persönliches Software-Zertifikat hoch. Organisationszertifikate werden nicht unterstützt.",
  "Certificate expired": "Das Zertifikat ist abgelaufen.",
};

async function certificateRequest(path: string, body: object): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await request(path, body);
  } catch {
    throw new TaxYearError(502, "ELSTER ist gerade nicht erreichbar. Versuch es später erneut.");
  }
  if (response.status === 503) {
    const error: unknown = await response.json().catch(() => null);
    if (isRecord(error) && error.error === "Certificate storage is not configured")
      throw new TaxYearError(503, "Die Zertifikatsablage ist noch nicht eingerichtet.");
  }
  if (response.status === 422) {
    const error: unknown = await response.json().catch(() => null);
    if (isRecord(error) && typeof error.error === "string" && Object.hasOwn(CERTIFICATE_ERRORS, error.error))
      throw new TaxYearError(422, CERTIFICATE_ERRORS[error.error]!);
  }
  const result = response.ok ? await response.json().catch(() => null) : null;
  if (!isRecord(result)) throw new TaxYearError(502, "Der ELSTER-Dienst hat unerwartet geantwortet.");
  return result;
}

export async function sealCertificate(input: { pfxBase64: string; pin: string; userId: string }) {
  const { pfxEncBase64, test, validUntil } = await certificateRequest("/certificates/seal", input);
  if (
    typeof pfxEncBase64 !== "string" ||
    typeof test !== "boolean" ||
    typeof validUntil !== "string" ||
    !/^\d{14}Z$/.test(validUntil)
  )
    throw new TaxYearError(502, "Der ELSTER-Dienst hat unerwartet geantwortet.");
  return { pfxEnc: Buffer.from(pfxEncBase64, "base64"), test, validUntil };
}

const optionalToken = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : undefined;

export async function submitXml(input: {
  xml: string;
  datenartVersion: string;
  pfxEncBase64: string;
  pin: string;
  userId: string;
}) {
  const body = await certificateRequest("/submit", input);
  const { code, fehler, hinweise, pdfBase64 } = body;
  if (
    typeof code !== "number" ||
    !Number.isInteger(code) ||
    code < 0 ||
    !Array.isArray(fehler) ||
    !fehler.every(isEricMeldung) ||
    !Array.isArray(hinweise) ||
    !hinweise.every(isEricMeldung) ||
    (pdfBase64 !== undefined && typeof pdfBase64 !== "string")
  )
    throw new TaxYearError(502, "Der ELSTER-Dienst hat unerwartet geantwortet.");
  // INVARIANT: never pass on ndhXml or fehlertextTH, they can carry the Ordnungsbegriff.
  return {
    code,
    fehler,
    hinweise,
    pdfBase64,
    telenummer: optionalToken(body.telenummer),
    transferticket: optionalToken(body.transferticket),
    returncodeTH: optionalToken(body.returncodeTH),
  };
}
