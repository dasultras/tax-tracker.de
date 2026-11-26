import { parseEnv } from "@tax-tracker/shared/env";

export type EricCheckKind = "idnr" | "iban" | "bic" | "bufa";
export type Landnummer = { landNr: string; name: string };
export type Finanzamt = { bufaNr: string; name: string };
type Fetcher = (request: Request) => Promise<Response>;

const { ERIC_URL } = parseEnv(process.env);
let fetcher: Fetcher = fetch;

// WHY: unit tests run without the native ERiC process
export function setEricFetcher(next: Fetcher): void {
  fetcher = next;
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
