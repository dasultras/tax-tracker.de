import type { ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { parseEnv } from "@tax-tracker/shared/env";
import { logEvent } from "../logger";

export type AddressSuggestion = Pick<
  ProfileDraft["adresse"],
  "strasse" | "hausnr" | "hausnr_zusatz" | "plz" | "plz_ausland" | "ort" | "staat"
>;
type Fetcher = (request: Request) => Promise<Response>;

const { OPENPLZ_URL, PHOTON_URL, VALHALLA_URL } = parseEnv(process.env);
let fetcher: Fetcher = fetch;

// WHY: tests must never reach the public address or routing services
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

function photonUrl(query: string, limit: number): URL {
  const url = new URL("api/", PHOTON_URL);
  url.search = new URLSearchParams([
    ["q", query],
    ["lang", "de"],
    ["limit", String(limit)],
    ["layer", "house"],
    ["layer", "street"],
  ]).toString();
  return url;
}

// WHY: OpenPLZ answers German streets in ~50 ms; Photon adds partial words and foreign addresses but is often unreachable
// INVARIANT: the query and the returned addresses are Class B and never reach the log
export async function searchAddresses(query: string): Promise<AddressSuggestion[] | null> {
  const official = await searchOpenPlz(query);
  if (official?.length) return official;
  return (await fetchSuggestions(photonUrl(query, 6), 2_500, parsePhoton)) ?? official;
}

function addressQuery({ strasse, hausnr, hausnr_zusatz, plz, plz_ausland, ort, staat }: AddressSuggestion) {
  const street = [strasse, `${hausnr ?? ""}${hausnr_zusatz ?? ""}`].filter(Boolean).join(" ");
  return [street, [plz ?? plz_ausland, ort].filter(Boolean).join(" "), staat].filter(Boolean).join(", ");
}

// INVARIANT: never log request URLs, bodies or thrown errors. All three can contain Class B data.
async function commuteRequest(service: "photon" | "valhalla", request: Request): Promise<unknown> {
  try {
    const response = await fetcher(request);
    if (response.ok) return await response.json();
    if (service === "valhalla" && response.status === 400) {
      // Valhalla also uses HTTP 400 for malformed requests. Only routing failures are user-correctable.
      const body: unknown = await response.json();
      if (isRecord(body) && (body.error_code === 170 || body.error_code === 171 || body.error_code === 442))
        return "unresolved";
    }
    logEvent("warn", "commute_unavailable", { service, status: response.status });
  } catch {
    logEvent("warn", "commute_unavailable", { service, reason: request.signal.aborted ? "timeout" : "request_failed" });
  }
  return null;
}

async function geocode(address: AddressSuggestion) {
  const body = await commuteRequest(
    "photon",
    new Request(photonUrl(addressQuery(address), 1).href, {
      headers: { "user-agent": "tax-tracker" },
      signal: AbortSignal.timeout(4_000),
    }),
  );
  if (!isRecord(body) || !Array.isArray(body.features)) return "unavailable";
  const first = body.features[0];
  const coordinates = isRecord(first) && isRecord(first.geometry) ? first.geometry.coordinates : null;
  if (!Array.isArray(coordinates)) return "unresolved";
  const [lon, lat] = coordinates;
  return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90
    ? { lat, lon }
    : "unresolved";
}

export async function calculateCommuteDistance(from: AddressSuggestion, to: AddressSuggestion) {
  const locations = await Promise.all([geocode(from), geocode(to)]);
  if (locations.includes("unavailable")) return "unavailable";
  if (locations.includes("unresolved")) return "unresolved";
  const body = await commuteRequest(
    "valhalla",
    new Request(VALHALLA_URL, {
      method: "POST",
      headers: { "user-agent": "tax-tracker", "content-type": "application/json" },
      body: JSON.stringify({
        locations,
        costing: "auto",
        costing_options: { auto: { shortest: true } },
        units: "kilometers",
      }),
      signal: AbortSignal.timeout(6_000),
    }),
  );
  if (body === "unresolved") return body;
  const summary = isRecord(body) && isRecord(body.trip) ? body.trip.summary : null;
  const length = isRecord(summary) ? summary.length : null;
  if (typeof length !== "number" || !Number.isFinite(length) || length < 0) return "unavailable";
  // § 9 Abs. 1 Satz 3 Nr. 4 Satz 2 EStG counts full kilometres before display rounding.
  return { km: Math.floor(length), routeKm: Math.round(length * 10) / 10 };
}
