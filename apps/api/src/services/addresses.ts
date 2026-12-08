import type { ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { parseEnv } from "@tax-tracker/shared/env";
import { logEvent } from "../logger";

export type AddressSuggestion = Pick<
  ProfileDraft["adresse"],
  "strasse" | "hausnr" | "hausnr_zusatz" | "plz" | "plz_ausland" | "ort" | "staat"
>;
type Fetcher = (request: Request) => Promise<Response>;

const { PHOTON_URL } = parseEnv(process.env);
let fetcher: Fetcher = fetch;

// WHY: tests must never reach the public Photon instance
export function setPhotonFetcher(next: Fetcher): void {
  fetcher = next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export function splitHouseNumber(value: string): Pick<AddressSuggestion, "hausnr" | "hausnr_zusatz"> {
  const match = /^(\d{1,4})(?!\d)\s*(\S.{0,5})?$/.exec(value.trim());
  if (!match) return {};
  return match[2] ? { hausnr: match[1], hausnr_zusatz: match[2] } : { hausnr: match[1] };
}

export function parsePhoton(body: unknown): AddressSuggestion[] | null {
  if (!isRecord(body) || !Array.isArray(body.features)) return null;
  const suggestions = body.features.flatMap((feature): AddressSuggestion[] => {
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
  });
  return [...new Map(suggestions.map((suggestion) => [JSON.stringify(suggestion), suggestion])).values()];
}

// INVARIANT: the query and the returned addresses are Class B and never reach the log
export async function searchAddresses(query: string): Promise<AddressSuggestion[] | null> {
  const url = new URL("api/", PHOTON_URL);
  url.search = new URLSearchParams([
    ["q", query],
    ["lang", "de"],
    ["limit", "6"],
    ["layer", "house"],
    ["layer", "street"],
  ]).toString();
  try {
    const response = await fetcher(
      new Request(url.href, { headers: { "user-agent": "tax-tracker" }, signal: AbortSignal.timeout(4_000) }),
    );
    if (!response.ok) {
      logEvent("warn", "address_search_unavailable", { status: response.status });
      return null;
    }
    const suggestions = parsePhoton(await response.json());
    if (!suggestions) logEvent("warn", "address_search_unavailable", { reason: "unexpected_response" });
    return suggestions;
  } catch (error) {
    logEvent("warn", "address_search_unavailable", { reason: error instanceof Error ? error.name : "unknown" });
    return null;
  }
}
