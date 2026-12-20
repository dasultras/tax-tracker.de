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

const MAX_DEFERRED_ROUTES = 512;
const deferredRoutes = new Set<string>();

// WHY: tests must never reach the public address or routing services
export function setAddressFetcher(next: Fetcher): void {
  fetcher = next;
  deferredRoutes.clear();
}

function deferRoute(fingerprint: string): void {
  deferredRoutes.delete(fingerprint);
  deferredRoutes.add(fingerprint);
  if (deferredRoutes.size > MAX_DEFERRED_ROUTES) {
    const oldest = deferredRoutes.values().next().value;
    if (oldest !== undefined) deferredRoutes.delete(oldest);
  }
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
  service: "openplz" | "photon",
  url: URL,
  timeoutMs: number,
  parse: (body: unknown) => AddressSuggestion[] | null,
): Promise<AddressSuggestion[] | null> {
  try {
    const response = await fetcher(
      new Request(url.href, {
        redirect: "error",
        headers: { "user-agent": "tax-tracker" },
        signal: AbortSignal.timeout(timeoutMs),
      }),
    );
    if (!response.ok) {
      logEvent("warn", "address_search_unavailable", { service, status: response.status });
      return null;
    }
    const suggestions = parse(await response.json());
    if (!suggestions) logEvent("warn", "address_search_unavailable", { service, reason: "unexpected_response" });
    return suggestions;
  } catch {
    logEvent("warn", "address_search_unavailable", { service, reason: "request_failed" });
    return null;
  }
}

function searchOpenPlz(query: string): Promise<AddressSuggestion[] | null> {
  const { searchTerm, houseNumber } = parseOpenPlzQuery(query);
  const url = new URL("de/FullTextSearch", OPENPLZ_URL);
  url.search = new URLSearchParams({ searchTerm, pageSize: "6" }).toString();
  return fetchSuggestions("openplz", url, 2_000, (body) => parseOpenPlz(body, houseNumber));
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
  return (await fetchSuggestions("photon", photonUrl(query, 6), 2_500, parsePhoton)) ?? official;
}

function canonical(value: unknown): string {
  return text(value)?.normalize("NFC").replace(/\s+/g, " ").toLowerCase() ?? "";
}

function canonicalStreet(value: unknown, country: string) {
  const street = canonical(value);
  return country === "deutschland" ? street.replace(/str(?:\.|asse)$/, "straße") : street;
}

export function routingAddress({ strasse, hausnr, hausnr_zusatz, plz, plz_ausland, ort, staat }: AddressSuggestion) {
  const city = canonical(ort);
  const postcode = canonical(plz ?? plz_ausland);
  const country = canonical(staat) || (plz ? "deutschland" : "");
  const line = canonical(strasse);
  if (!city || !line || (!postcode && !country)) return;
  const match = !hausnr && /^(.+?)\s+(\d+\s*(?:[a-z]|[-/]\w+)?)$/.exec(line);
  const street = canonicalStreet(match ? match[1] : line, country);
  const number = canonical(match ? match[2] : (hausnr ?? "") + (hausnr_zusatz ?? "")).replaceAll(" ", "");
  return { street, number, postcode, city, country };
}

type RoutingAddress = NonNullable<ReturnType<typeof routingAddress>>;
export type Route = readonly [RoutingAddress, RoutingAddress];
type Point = { lon: number; lat: number };

function photonPoint(body: unknown, address: RoutingAddress): Point | undefined {
  if (!isRecord(body) || !Array.isArray(body.features)) return;
  const first: unknown = body.features[0];
  if (!isRecord(first) || !isRecord(first.properties) || !isRecord(first.geometry)) return;
  const { properties: p, geometry } = first;
  const street = p.street ?? (p.type === "street" ? p.name : undefined);
  if (canonicalStreet(street, address.country) !== address.street || canonical(p.city) !== address.city) return;
  if (address.postcode && canonical(p.postcode) !== address.postcode) return;
  if (address.number && canonical(p.housenumber).replaceAll(" ", "") !== address.number) return;
  const country = canonical(p.countrycode) === "de" ? "deutschland" : canonical(p.country ?? p.countrycode);
  if (address.country && (country || !address.postcode) && country !== address.country) return;
  if (geometry.type !== "Point" || !Array.isArray(geometry.coordinates)) return;
  const [lon, lat] = geometry.coordinates;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return;
  return { lon, lat };
}

const publicValhalla = new URL(VALHALLA_URL).hostname === "valhalla1.openstreetmap.de";
let publicQueue = Promise.resolve();
let nextStart = 0;

export async function calculateDistances(jobs: ReadonlyMap<string, Route>): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!jobs.size) return result;
  const budgetMs = 3000;
  const budget = AbortSignal.timeout(budgetMs);
  const deadline = performance.now() + budgetMs;
  const done = new Promise<void>((resolve) => budget.addEventListener("abort", () => resolve(), { once: true }));
  const expired = () => budget.aborted || performance.now() >= deadline;
  const stopped = new Set<string>();
  const points = new Map<string, Promise<Point | undefined>>();

  async function request(
    service: "photon" | "valhalla",
    url: string,
    body?: Uint8Array<ArrayBuffer>,
  ): Promise<unknown> {
    if (expired() || stopped.has(service)) return;
    const signal = AbortSignal.any([budget, AbortSignal.timeout(body ? 1500 : 1200)]);
    try {
      const aborted = new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
      const response = await Promise.race([
        aborted,
        fetcher(
          new Request(url, {
            method: body ? "POST" : "GET",
            body,
            redirect: "error",
            signal,
            headers: { "user-agent": "tax-tracker", ...(body ? { "x-client-id": "tax-tracker" } : {}) },
          }),
        ),
      ]);
      if (!response) return;
      if (response.status === 429) stopped.add(service);
      if (!response.ok) {
        logEvent("warn", "commute_unavailable", { service, status: response.status });
        return;
      }
      const data: unknown = await Promise.race([aborted, response.json()]);
      if (!signal.aborted) return data;
    } catch {
      logEvent("warn", "commute_unavailable", { service, reason: signal.aborted ? "timeout" : "request_failed" });
    }
  }

  function geocode(address: RoutingAddress) {
    const { street, number, postcode, city, country } = address;
    const query = [[street, number].filter(Boolean).join(" "), [postcode, city].filter(Boolean).join(" "), country]
      .filter(Boolean)
      .join(", ");
    const key = JSON.stringify(address);
    let point = points.get(key);
    if (!point) {
      point = request("photon", photonUrl(query, 1).href).then((body) => photonPoint(body, address));
      points.set(key, point);
    }
    return point;
  }

  const prioritized: [string, Route][] = [];
  for (const entry of jobs) {
    if (!deferredRoutes.has(entry[0])) prioritized.push(entry);
  }
  for (const fingerprint of deferredRoutes) {
    const route = jobs.get(fingerprint);
    if (route) prioritized.push([fingerprint, route]);
  }
  const queue = prioritized.slice(0, 8).values();
  async function worker(): Promise<void> {
    const job = queue.next();
    if (job.done || expired() || stopped.has("valhalla")) return;
    const [fingerprint, [home, work]] = job.value;
    const locations = await Promise.all([geocode(home), geocode(work)]);
    if (!locations[0] || !locations[1]) {
      deferRoute(fingerprint);
      return worker();
    }
    const body = new TextEncoder().encode(
      JSON.stringify({
        locations,
        costing: "auto",
        costing_options: { auto: { shortest: true } },
        units: "kilometers",
      }),
    );
    async function route() {
      if (publicValhalla) {
        const wait = nextStart - performance.now();
        if (nextStart >= deadline || expired() || stopped.has("valhalla")) return;
        if (wait > 0) await Bun.sleep(Math.ceil(wait));
        if (expired()) return;
        nextStart = performance.now() + 1000;
      }
      const data = await request("valhalla", VALHALLA_URL, body);
      const summary = isRecord(data) && isRecord(data.trip) ? data.trip.summary : null;
      const length = isRecord(summary) ? summary.length : null;
      if (typeof length === "number" && length >= 0 && Number.isSafeInteger(Math.floor(length)))
        result.set(fingerprint, Math.floor(length));
    }
    if (publicValhalla) {
      publicQueue = publicQueue.then(route);
      await Promise.race([publicQueue, done]);
    } else await route();
    if (result.has(fingerprint)) deferredRoutes.delete(fingerprint);
    else deferRoute(fingerprint);
    return worker();
  }
  await Promise.all([worker(), worker()]);
  return result;
}
