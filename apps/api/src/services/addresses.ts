import type { ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { parseEnv } from "@tax-tracker/shared/env";
import { logEvent } from "../logger";

export type AddressSuggestion = Pick<
  ProfileDraft["adresse"],
  "strasse" | "hausnr" | "hausnr_zusatz" | "plz" | "plz_ausland" | "ort" | "staat"
>;
type Fetcher = (request: Request) => Promise<Response>;

const { OPENPLZ_URL, PHOTON_URL } = parseEnv(process.env);
let fetcher: Fetcher = fetch;

// WHY: tests must never reach the public OpenPLZ or Photon instances
export function setAddressFetcher(next: Fetcher): void {
  fetcher = next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function unique(suggestions: AddressSuggestion[]): AddressSuggestion[] {
  return [...new Map(suggestions.map((suggestion) => [JSON.stringify(suggestion), suggestion])).values()];
}

export function splitHouseNumber(value: string): Pick<AddressSuggestion, "hausnr" | "hausnr_zusatz"> {
  const match = /^(\d{1,4})(?!\d)\s*(\S.{0,5})?$/.exec(value.trim());
  if (!match) return {};
  return match[2] ? { hausnr: match[1], hausnr_zusatz: match[2] } : { hausnr: match[1] };
}

// WHY: OpenPLZ matches whole words, knows no house numbers and abbreviates "Straße" as "Str."
export function parseOpenPlzQuery(query: string): { searchTerm: string; houseNumber?: string } {
  const words = query.split(/[\s,]+/).filter(Boolean);
  const index = words.findLastIndex((word) => /^\d{1,4}(?:[a-z]|[-/]\w{1,4})?$/i.test(word));
  if (index === -1) return { searchTerm: normalizeStreet(words) };
  const suffix = /^[a-z]$/i.test(words[index + 1] ?? "") ? 1 : 0;
  const houseNumber = words.slice(index, index + 1 + suffix).join("");
  words.splice(index, 1 + suffix);
  return { searchTerm: normalizeStreet(words), houseNumber };
}

function normalizeStreet(words: string[]): string {
  return words.map((word) => word.replace(/(s)tra(?:ß|ss)e$/i, "$1tr.")).join(" ");
}

export function parseOpenPlz(body: unknown, houseNumber?: string): AddressSuggestion[] | null {
  if (!Array.isArray(body)) return null;
  const hausnr = houseNumber ? splitHouseNumber(houseNumber) : {};
  return unique(
    body.flatMap((street): AddressSuggestion[] => {
      if (!isRecord(street)) return [];
      const strasse = text(street.name);
      const plz = text(street.postalCode);
      const ort = text(street.locality);
      return strasse && plz && ort ? [{ strasse, ...hausnr, plz, ort }] : [];
    }),
  );
}

export function parsePhoton(body: unknown): AddressSuggestion[] | null {
  if (!isRecord(body) || !Array.isArray(body.features)) return null;
  return unique(
    body.features.flatMap((feature): AddressSuggestion[] => {
      const properties = isRecord(feature) && isRecord(feature.properties) ? feature.properties : {};
      const strasse = text(properties.street) ?? (properties.type === "street" ? text(properties.name) : undefined);
      const ort = text(properties.city);
      if (!strasse || !ort) return [];
      const housenumber = text(properties.housenumber);
      const postcode = text(properties.postcode);
      const staat = text(properties.country);
      const inland = properties.countrycode === "DE";
      return [
        {
          strasse,
          ...(housenumber ? splitHouseNumber(housenumber) : {}),
          ...(postcode ? (inland ? { plz: postcode } : { plz_ausland: postcode }) : {}),
          ort,
          ...(!inland && staat ? { staat } : {}),
        },
      ];
    }),
  );
}

async function fetchSuggestions(
  url: URL,
  timeoutMs: number,
  parse: (body: unknown) => AddressSuggestion[] | null,
): Promise<AddressSuggestion[] | null> {
  const path = url.pathname;
  try {
    const response = await fetcher(
      new Request(url.href, { headers: { "user-agent": "tax-tracker" }, signal: AbortSignal.timeout(timeoutMs) }),
    );
    if (!response.ok) {
      logEvent("warn", "address_search_unavailable", { path, status: response.status });
      return null;
    }
    const suggestions = parse(await response.json());
    if (!suggestions) logEvent("warn", "address_search_unavailable", { path, reason: "unexpected_response" });
    return suggestions;
  } catch (error) {
    logEvent("warn", "address_search_unavailable", { path, reason: error instanceof Error ? error.name : "unknown" });
    return null;
  }
}

function searchOpenPlz(query: string): Promise<AddressSuggestion[] | null> {
  const { searchTerm, houseNumber } = parseOpenPlzQuery(query);
  const url = new URL("de/FullTextSearch", OPENPLZ_URL);
  url.search = new URLSearchParams({ searchTerm, pageSize: "6" }).toString();
  return fetchSuggestions(url, 2_000, (body) => parseOpenPlz(body, houseNumber));
}

function searchPhoton(query: string): Promise<AddressSuggestion[] | null> {
  const url = new URL("api/", PHOTON_URL);
  url.search = new URLSearchParams([
    ["q", query],
    ["lang", "de"],
    ["limit", "6"],
    ["layer", "house"],
    ["layer", "street"],
  ]).toString();
  return fetchSuggestions(url, 2_500, parsePhoton);
}

// WHY: OpenPLZ answers German streets in ~50 ms; Photon adds partial words and foreign addresses but is often unreachable
// INVARIANT: the query and the returned addresses are Class B and never reach the log
export async function searchAddresses(query: string): Promise<AddressSuggestion[] | null> {
  const official = await searchOpenPlz(query);
  if (official?.length) return official;
  return (await searchPhoton(query)) ?? official;
}
