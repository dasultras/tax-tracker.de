import { afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { ERIC_NOTICE_VERSION } from "@tax-tracker/shared/contracts/me";
import type { Profile } from "@tax-tracker/shared/contracts/profile";
import { open, seal } from "@tax-tracker/shared/crypto";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { oauthClient, oauthClientResource, oauthResource } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { app } from "../app";
import { auth, mcpResource } from "../auth";
import { database } from "../db";
import { setAddressFetcher } from "../services/addresses";
import { acknowledgeEricNotice } from "../services/eric-notice";
import { setEricFetcher } from "../services/eric";
import { getCompleteProfile, getProfileStatus, readProfile, saveProfile } from "../services/profile";

const { API_URL, DATA_KEY } = parseEnv(process.env);
const clientId = "profile-test-client";
const redirectUri = "https://mcp-client.example/profile-callback";
const verifier = "profile-test-pkce-verifier-0123456789-abcdefgh";
const invalidIban = "DE02120300000000202051";

const profile: Profile = {
  person: { idnr: "86095742719", name: "Muster", vorname: "Erika", geburtsdatum: "1990-04-12" },
  adressen: [{ id: "home", strasse: "Hauptstraße", hausnr: "12", plz: "46535", ort: "Dinslaken" }],
  telefon: "02064 123456",
  bufa: "5104",
  stnr13: "5104012345678",
  bank: { iban: "DE89370400440532013000", bic: "COBADEFFXXX", keine: false },
  religion: [{ ab: "2022-01-01", code: "11" }],
  staetten: [
    {
      id: "staette-1",
      label: "Betrieb Dinslaken",
      plz: "46535",
      ort: "Dinslaken",
      strasse: "Werkstraße 1",
      von: "2020-01-01",
    },
  ],
};

let userId = "";
let cookie = "";
let officeRequests = 0;
let ericDown = false;

function request(path: string, init?: RequestInit) {
  return app.handle(new Request(new URL(path, API_URL).href, init));
}

function putProfile(body: object, headers: Record<string, string> = { cookie }) {
  return request("/api/v1/profile", {
    method: "PUT",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function listAllOffices() {
  return request("/api/v1/profile/finanzaemter/alle", { headers: { cookie } });
}

function searchAddress(q: string, headers: Record<string, string> = { cookie }) {
  return request("/api/v1/profile/adressen", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ q }),
  });
}

function captureLogs() {
  return (["log", "info", "warn", "error"] as const).map((method) =>
    spyOn(console, method).mockImplementation(() => {}),
  );
}

function logOutput(logs: ReturnType<typeof captureLogs>) {
  return logs.flatMap((log) => log.mock.calls.flat()).join("\n");
}

async function accessToken(): Promise<string> {
  const authorize = await request(
    `/api/auth/oauth2/authorize?${new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: mcpStatusScope,
      resource: mcpResource,
      code_challenge_method: "S256",
      code_challenge: new Bun.CryptoHasher("sha256").update(verifier).digest("base64url"),
    })}`,
    { headers: { cookie, accept: "text/html" } },
  );
  const code = new URL(authorize.headers.get("location") ?? "", API_URL).searchParams.get("code");
  if (!code) throw new Error("Missing authorization code");
  const exchange = await request("/api/auth/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      resource: mcpResource,
    }),
  });
  const body: unknown = await exchange.json();
  if (typeof body !== "object" || body === null || !("access_token" in body) || typeof body.access_token !== "string") {
    throw new Error("Missing access token");
  }
  return body.access_token;
}

beforeAll(async () => {
  migrateDatabase(database);
  setEricFetcher(async (incoming) => {
    const url = new URL(incoming.url);
    if (ericDown) throw new TypeError("fetch failed");
    if (url.pathname === "/finanzaemter") {
      officeRequests += 1;
      return url.searchParams.get("land") === "51"
        ? Response.json({ finanzaemter: [{ bufaNr: "5104", name: "Finanzamt Dinslaken" }] })
        : url.searchParams.has("land")
          ? Response.json({ error: "Unknown Finanzamt land number" }, { status: 404 })
          : Response.json({ landnummern: [{ landNr: "51", name: "Nordrhein-Westfalen (51)" }] });
    }
    const body: unknown = await incoming.json();
    if (typeof body !== "object" || body === null || !("kind" in body)) {
      return Response.json({ error: "Invalid request" }, { status: 422 });
    }
    if (body.kind === "steuernummer") {
      const ok = "steuernummerBescheid" in body && body.steuernummerBescheid === "104/123/45678";
      return Response.json(ok ? { ok: true, stnr13: "5104012345678" } : { ok: false });
    }
    return Response.json({ ok: "value" in body && body.value !== invalidIban });
  });

  database
    .insert(oauthResource)
    .values({ id: "mcp", identifier: mcpResource, name: "MCP" })
    .onConflictDoNothing()
    .run();
  database
    .insert(oauthClient)
    .values({
      id: clientId,
      clientId,
      redirectUris: [redirectUri],
      tokenEndpointAuthMethod: "none",
      grantTypes: ["authorization_code"],
      scopes: [mcpStatusScope],
      requirePKCE: true,
      skipConsent: true,
      name: "Profile Test Client",
    })
    .run();
  database.insert(oauthClientResource).values({ id: clientId, clientId, resourceId: mcpResource }).run();

  const { internalAdapter, authCookies, secret } = await auth.$context;
  const email = "alice@tax-tracker.local";
  const user =
    (await internalAdapter.findUserByEmail(email))?.user ??
    (await internalAdapter.createUser({ email, name: "Alice", emailVerified: true }, { method: "oauth" }));
  if (!user) throw new Error("Missing test user");
  const session = await internalAdapter.createSession(user.id);
  if (!session) throw new Error("Missing test session");
  userId = user.id;
  cookie = `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${await makeSignature(session.token, secret)}`)}`;
  acknowledgeEricNotice(userId);
});

const providerCalls: Request[] = [];
const distance = { wohnort_id: "home", staette_id: "staette-1", km: 12 };

async function provider(req: Request) {
  providerCalls.push(req);
  if (req.method === "POST") return Response.json({ trip: { summary: { length: 12.99 } } });
  const q = new URL(req.url).searchParams.get("q")!;
  const [street, housenumber] = q.split(",")[0]!.split(" ");
  return Response.json({
    features: [
      {
        properties: { street, housenumber, postcode: "46535", city: "Dinslaken", countrycode: "DE" },
        geometry: { type: "Point", coordinates: [6.7312, 51.5634] },
      },
    ],
  });
}

beforeEach(() => {
  providerCalls.length = 0;
  setAddressFetcher(provider);
});
afterEach(() => {
  setAddressFetcher(fetch);
  mock.restore();
});

describe("profile", () => {
  test("requires a web session", async () => {
    expect((await request("/api/v1/profile")).status).toBe(401);
  });

  test("requires the current ERiC notice before checking tax data", async () => {
    const previousVersion = "previous";
    database.$client.run("update eric_notice_acknowledgements set version = ? where user_id = ?", [
      previousVersion,
      userId,
    ]);
    const headers = { cookie, "content-type": "application/json" };
    const acknowledge = (version: string, authenticated = true, accountId = userId) =>
      request("/api/v1/me/eric-notice", {
        method: "PUT",
        headers: authenticated ? headers : { "content-type": "application/json" },
        body: JSON.stringify({ version, accountId }),
      });
    try {
      expect(await (await request("/api/v1/me", { headers })).json()).toMatchObject({ ericNoticeAcknowledged: false });
      expect((await request("/api/v1/profile", { headers })).status).toBe(200);
      expect((await request("/api/v1/profile/finanzaemter", { headers })).status).toBe(403);
      expect((await putProfile(profile)).status).toBe(403);
      expect(providerCalls).toHaveLength(0);
      expect((await request("/api/v1/years/2022/validate", { method: "POST", headers })).status).toBe(403);
      expect((await request("/api/v1/years/2022/preview.pdf", { headers })).status).toBe(403);
      expect((await acknowledge(ERIC_NOTICE_VERSION, false)).status).toBe(401);
      expect((await acknowledge(previousVersion)).status).toBe(422);
      expect((await acknowledge(ERIC_NOTICE_VERSION, true, "different-account")).status).toBe(409);
      expect(await (await request("/api/v1/me", { headers })).json()).toMatchObject({ ericNoticeAcknowledged: false });
      expect((await acknowledge(ERIC_NOTICE_VERSION)).status).toBe(204);
      expect(await (await request("/api/v1/me", { headers })).json()).toMatchObject({ ericNoticeAcknowledged: true });
      expect((await request("/api/v1/profile/finanzaemter", { headers })).status).toBe(200);
      expect(
        database.query.ericNoticeAcknowledgements.findFirst({ where: (row, { eq }) => eq(row.userId, userId) }).sync(),
      ).toEqual({ userId, version: ERIC_NOTICE_VERSION, acknowledgedAt: expect.any(Date) });
    } finally {
      acknowledgeEricNotice(userId);
    }
  });

  test("saves and reloads the profile encrypted per user", async () => {
    expect(await (await request("/api/v1/profile", { headers: { cookie } })).json()).toEqual({
      profile: null,
      legacyWohnortId: null,
      commuteDistances: [],
    });

    saveProfile(userId, profile);
    expect(await (await request("/api/v1/profile", { headers: { cookie } })).json()).toEqual({
      profile,
      legacyWohnortId: "home",
      commuteDistances: [],
    });
    const saved = await putProfile(profile);
    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toBe("no-store");
    expect(await saved.json()).toEqual({ profile, legacyWohnortId: "home", commuteDistances: [distance] });
    const reloaded = await request("/api/v1/profile", { headers: { cookie } });
    expect(reloaded.headers.get("cache-control")).toBe("no-store");
    expect(await reloaded.json()).toEqual({ profile, legacyWohnortId: "home", commuteDistances: [distance] });
    expect(providerCalls).toHaveLength(3);

    const row = database.$client
      .query<{ data_enc: Uint8Array }, [string]>("select data_enc from profiles where user_id = ?")
      .get(userId);
    if (!row || !DATA_KEY) throw new Error("Missing stored profile");
    const stored = Buffer.from(row.data_enc);
    for (const value of [profile.bank.iban, profile.person.idnr, profile.stnr13, profile.person.name]) {
      if (!value) throw new Error("Missing fixture value");
      expect(stored.includes(value)).toBe(false);
    }
    expect(JSON.parse(Buffer.from(open(stored, DATA_KEY, `profiles:${userId}`)).toString("utf8"))).toEqual({
      ...profile,
      legacy_wohnort_id: "home",
      commute_distances: [{ ...distance, fingerprint: expect.stringMatching(/^v1:[a-f0-9]{64}$/) }],
    });
    expect(() => open(stored, DATA_KEY, "profiles:other-user")).toThrow();
  });

  test("drops bank details when there is no bank account", async () => {
    const response = await putProfile({ ...profile, bank: { ...profile.bank, iban: invalidIban, keine: true } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      profile: { ...profile, bank: { keine: true } },
      legacyWohnortId: "home",
      commuteDistances: [distance],
    });
    expect((await putProfile(profile)).status).toBe(200);
  });

  test("rejects an invalid IBAN without echoing or logging it", async () => {
    const logs = captureLogs();
    const response = await putProfile({ ...profile, bank: { ...profile.bank, iban: invalidIban } });
    const body = await response.text();

    expect(response.status).toBe(422);
    expect(JSON.parse(body)).toEqual({
      type: "validation",
      errors: [{ path: "bank.iban", message: expect.any(String) }],
    });
    expect(providerCalls).toHaveLength(0);
    expect(body).not.toContain(invalidIban);
    const output = logs.flatMap((log) => log.mock.calls.flat()).join("\n");
    expect(output).toContain("profile_check_failed");
    expect(output).not.toContain(invalidIban);
  });

  test("saves an incomplete draft but keeps it out of ELSTER validation", async () => {
    const draft = {
      person: { vorname: "Erika" },
      adressen: [{ id: "home" }],
      stnr13: profile.stnr13,
      bank: { keine: false },
      religion: [],
      staetten: [],
    };
    try {
      expect((await putProfile(draft)).status).toBe(200);
      expect(await (await request("/api/v1/profile", { headers: { cookie } })).json()).toEqual({
        profile: draft,
        legacyWohnortId: "home",
        commuteDistances: [],
      });
      expect((await getProfileStatus(userId)).filled).toMatchObject({
        person: false,
        adresse: false,
        bufa: false,
        bank: false,
        stnr13: true,
      });
      expect(getCompleteProfile(readProfile(database, userId))).toBeNull();
      const validation = await request("/api/v1/years/2022/validate", { method: "POST", headers: { cookie } });
      expect(validation.status).toBe(422);
      expect(await validation.text()).toContain("Vervollständige zuerst dein Steuerprofil.");
    } finally {
      expect((await putProfile(profile)).status).toBe(200);
    }
    expect(getCompleteProfile(readProfile(database, userId))).toEqual(profile);
  });

  test("still checks the fields a draft fills in", async () => {
    const draft = { person: {}, adressen: [{ id: "home" }], bank: { keine: false }, religion: [], staetten: [] };
    const iban = await putProfile({ ...draft, bank: { keine: false, iban: invalidIban } });
    expect(iban.status).toBe(422);
    expect(await iban.json()).toMatchObject({ errors: [{ path: "bank.iban" }] });
    expect((await putProfile({ ...draft, person: { geburtsdatum: "2000-02-31" } })).status).toBe(422);
    expect((await putProfile({ ...draft, bufa: "5301", stnr13: profile.stnr13 })).status).toBe(422);
  });

  test("rejects a bufa that does not match the tax number", async () => {
    const logs = captureLogs();
    const response = await putProfile({ ...profile, bufa: "5301" });
    const body = await response.text();

    expect(response.status).toBe(422);
    expect(JSON.parse(body)).toMatchObject({ type: "validation", errors: [{ path: "bufa" }] });
    expect(body).not.toContain(profile.stnr13);
    expect(logs.flatMap((log) => log.mock.calls.flat()).join("\n")).not.toContain(profile.stnr13);
  });

  test("exposes only filled flags and the KI name and period of each Tätigkeitsstätte as status", async () => {
    expect(await getProfileStatus(userId)).toEqual({
      wohnorte: [{ id: "home", name: "Aktueller Wohnort" }],
      filled: {
        person: true,
        adresse: true,
        bufa: true,
        "person.idnr": true,
        telefon: true,
        stnr13: true,
        bank: true,
        religion: true,
        staetten: true,
      },
      staetten: [{ id: "staette-1", name: "Stätte 1", von: "2020-01-01" }],
    });
  });

  test("converts a Bescheid tax number without echoing failed input", async () => {
    const valid = await request("/api/v1/profile/steuernummer", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ steuernummerBescheid: "104/123/45678", landesNr: "51", bufaNr: "5104" }),
    });
    const invalid = await request("/api/v1/profile/steuernummer", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ steuernummerBescheid: "104/999/99999", landesNr: "51", bufaNr: "5104" }),
    });

    expect(await valid.json()).toEqual({ ok: true, stnr13: "5104012345678" });
    expect(await invalid.json()).toEqual({ ok: false });
  });

  test("proxies Finanzamt land numbers and offices", async () => {
    expect(await (await request("/api/v1/profile/finanzaemter", { headers: { cookie } })).json()).toEqual({
      landnummern: [{ landNr: "51", name: "Nordrhein-Westfalen (51)" }],
    });
    expect(await (await request("/api/v1/profile/finanzaemter?land=51", { headers: { cookie } })).json()).toEqual({
      finanzaemter: [{ bufaNr: "5104", name: "Finanzamt Dinslaken" }],
    });
    expect((await request("/api/v1/profile/finanzaemter?land=99", { headers: { cookie } })).status).toBe(404);
  });

  test("lists all Finanzämter with their Land once per process and retries after a failure", async () => {
    const logs = captureLogs();
    ericDown = true;
    expect((await listAllOffices()).status).toBe(500);
    ericDown = false;
    logs.forEach((log) => log.mockRestore());

    const before = officeRequests;
    const expected = {
      finanzaemter: [{ bufaNr: "5104", name: "Finanzamt Dinslaken", land: "Nordrhein-Westfalen (51)" }],
    };
    expect(await (await listAllOffices()).json()).toEqual(expected);
    expect(await (await listAllOffices()).json()).toEqual(expected);
    expect(officeRequests - before).toBe(2);
  });

  test("rejects cache injection and anonymous saves without egress and removes the old endpoint", async () => {
    expect((await putProfile({ ...profile, commute_distances: [distance] })).status).toBe(422);
    expect((await putProfile({ ...profile, legacyWohnortId: "home", commuteDistances: [distance] })).status).toBe(422);
    expect((await putProfile(profile, {})).status).toBe(401);
    expect((await request("/api/v1/profile/entfernung", { method: "POST", headers: { cookie } })).status).toBe(404);
    expect(providerCalls).toHaveLength(0);
  });

  test("rejects reintroducing a deleted legacy residence ID without egress", async () => {
    saveProfile(userId, profile);
    const replaced = {
      ...profile,
      adressen: [{ ...profile.adressen[0]!, id: "moved", hausnr: "99" }],
    };
    expect((await putProfile(replaced)).status).toBe(200);
    providerCalls.length = 0;

    const reused = {
      ...profile,
      adressen: [
        { ...profile.adressen[0]!, id: "moved", hausnr: "99" },
        { ...profile.adressen[0]!, id: "home", hausnr: "77", bis: "2024-12-31" },
      ],
    };
    const response = await putProfile(reused);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      type: "validation",
      errors: [{ path: "adressen.1.id", message: expect.any(String) }],
    });
    expect(providerCalls).toHaveLength(0);
  });

  test("reuses normalized addresses across moves and prunes ineligible or ambiguous pairs", async () => {
    saveProfile(userId, profile);
    const workplace = profile.staetten[0]!;
    await putProfile(profile, { cookie, "x-forwarded-for": "192.0.2.1", forwarded: "for=192.0.2.1" });
    expect(providerCalls).toHaveLength(3);
    for (const req of providerCalls)
      expect([...req.headers.keys()].toSorted()).toEqual(
        req.method === "POST" ? ["user-agent", "x-client-id"] : ["user-agent"],
      );
    providerCalls.length = 0;
    const updated = {
      ...profile,
      adressen: [{ ...profile.adressen[0]!, ort: " DINSLAKEN " }],
      staetten: [{ ...workplace, strasse: "werkstraße   1", label: "Neu" }],
    };
    expect(await (await putProfile(updated)).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: [distance],
    });
    expect(providerCalls).toHaveLength(0);
    const moved = {
      ...profile,
      adressen: [
        { ...profile.adressen[0]!, hausnr: "13" },
        { ...profile.adressen[0]!, id: "current", bis: "2020-01-01" },
      ],
    };
    const old = { ...distance, wohnort_id: "current" };
    expect(await (await putProfile(moved)).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: [distance, old],
    });
    expect(providerCalls).toHaveLength(3);
    providerCalls.length = 0;
    const later = { ...moved, staetten: [{ ...workplace, von: "2020-01-02" }] };
    expect(await (await putProfile(later)).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: [distance],
    });
    expect(await (await putProfile({ ...moved, staetten: [workplace, workplace] })).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: [],
    });
    expect(await (await putProfile({ ...profile, staetten: [] })).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: [],
    });
    expect(providerCalls).toHaveLength(0);
  });

  test("prioritizes open workplaces and the most recent overlaps within the route budget", async () => {
    saveProfile(userId, profile);
    const workplace = profile.staetten[0]!;
    const staetten = Array.from({ length: 10 }, (_, i) => ({
      ...workplace,
      id: String(i),
      strasse: "Werkweg " + i,
      bis: i === 0 ? undefined : "202" + i + "-12-31",
    }));
    const queries: string[] = [];
    setAddressFetcher(async (req) => {
      queries.push(new URL(req.url).searchParams.get("q")!.split(",")[0]!);
      return Response.json({ features: [] });
    });
    const saved = await putProfile({
      ...profile,
      staetten,
      adressen: [...profile.adressen, { ...profile.adressen[0]!, hausnr: "37", id: "past", bis: "2019-12-31" }],
    });
    expect(saved.status).toBe(200);
    expect(queries).toEqual([
      "hauptstraße 12",
      "werkweg 0",
      "werkweg 9",
      "werkweg 8",
      "werkweg 7",
      "werkweg 6",
      "werkweg 5",
      "werkweg 4",
      "werkweg 3",
    ]);
  });

  test("saves during an outage, drops stale distances and fills only missing routes on retry", async () => {
    saveProfile(userId, profile);
    await putProfile(profile);
    const changed = { ...profile, adressen: [{ ...profile.adressen[0]!, hausnr: "42" }] };
    setAddressFetcher(async () => new Response(null, { status: 503 }));
    const saved = await putProfile(changed);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ profile: changed, legacyWohnortId: "home", commuteDistances: [] });
    setAddressFetcher(provider);
    expect(await (await putProfile(changed)).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: [distance],
    });
    providerCalls.length = 0;
    const second = { ...profile.staetten[0]!, id: "constructor" };
    expect(await (await putProfile({ ...changed, staetten: [...profile.staetten, second] })).json()).toMatchObject({
      legacyWohnortId: "home",
      commuteDistances: expect.arrayContaining([distance, { ...distance, staette_id: "constructor" }]),
    });
    expect(providerCalls).toHaveLength(0);
  });

  test.each([true, false])("rejects the late save during concurrent writes (initial %p)", async (initial) => {
    if (initial) database.$client.run("delete from profiles where user_id = ?", [userId]);
    else saveProfile(userId, profile);
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    setAddressFetcher(async () => {
      started.resolve();
      await gate.promise;
      return Response.json({ features: [] });
    });
    const slow = putProfile(profile);
    await Promise.race([started.promise, slow]);
    const winner = { ...profile, staetten: [] };
    expect((await putProfile(winner)).status).toBe(200);
    gate.resolve();
    expect((await slow).status).toBe(409);
    expect(getCompleteProfile(readProfile(database, userId))).toEqual(winner);
  });

  describe("address search", () => {
    const query = "Hauptstraße 14a Dinslaken";
    const photonDinslaken = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            type: "house",
            street: "Hauptstraße",
            housenumber: "14a",
            postcode: "46535",
            city: "Dinslaken",
            country: "Deutschland",
            countrycode: "DE",
          },
        },
      ],
    };
    type Upstream = () => Promise<Response>;

    function routeUpstreams(openPlz: Upstream, photon: Upstream) {
      const calls: URL[] = [];
      setAddressFetcher(async (incoming) => {
        expect(incoming.redirect).toBe("error");
        expect([...incoming.headers]).toEqual([["user-agent", "tax-tracker"]]);
        const url = new URL(incoming.url);
        calls.push(url);
        return url.pathname === "/de/FullTextSearch" ? openPlz() : photon();
      });
      return calls;
    }

    const unavailable: [string, Upstream][] = [
      ["an upstream error", async () => Response.json({ message: "busy" }, { status: 503 })],
      ["an unexpected body", async () => Response.json({ message: query })],
      [
        "a network failure",
        async () => {
          throw new TypeError(`fetch failed for ${query}`);
        },
      ],
      [
        "a timeout",
        async () => {
          throw new DOMException(`timed out for ${query}`, "TimeoutError");
        },
      ],
    ];

    test("answers from OpenPLZ without the house number, caching or logging the address", async () => {
      const calls = routeUpstreams(
        async () => Response.json([{ name: "Hauptstr.", postalCode: "46535", locality: "Dinslaken" }]),
        async () => {
          throw new Error("must not be called");
        },
      );
      const logs = captureLogs();
      const response = await searchAddress(` ${query} `);

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({
        adressen: [{ strasse: "Hauptstr.", hausnr: "14", hausnr_zusatz: "a", plz: "46535", ort: "Dinslaken" }],
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.origin).toBe("https://openplzapi.org");
      expect(calls[0]?.searchParams.get("searchTerm")).toBe("Hauptstr. Dinslaken");
      expect(logOutput(logs)).toBe("");
    });

    test.each([["no match", async () => Response.json([])] as [string, Upstream], ...unavailable])(
      "falls back to Photon when OpenPLZ returns %s",
      async (_, openPlz) => {
        const calls = routeUpstreams(openPlz, async () => Response.json(photonDinslaken));
        const logs = captureLogs();
        const response = await searchAddress(query);

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          adressen: [{ strasse: "Hauptstraße", hausnr: "14", hausnr_zusatz: "a", plz: "46535", ort: "Dinslaken" }],
        });
        expect(calls).toHaveLength(2);
        expect(calls[1]?.searchParams.get("q")).toBe(query);
        expect(calls[1]?.searchParams.get("lang")).toBe("de");
        expect(calls[1]?.searchParams.getAll("layer")).toEqual(["house", "street"]);
        expect(logOutput(logs)).not.toContain("Hauptstr");
        expect(logOutput(logs)).not.toContain("Dinslaken");
      },
    );

    test.each(unavailable)("answers an empty list when OpenPLZ finds nothing and Photon has %s", async (_, photon) => {
      routeUpstreams(async () => Response.json([]), photon);
      const logs = captureLogs();
      const response = await searchAddress(query);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ adressen: [] });
      expect(logOutput(logs)).toContain('"service":"photon"');
      expect(logOutput(logs)).not.toContain("Hauptstr");
    });

    test.each(unavailable)(
      "answers 502 when both providers have %s without logging the address",
      async (_, failure) => {
        routeUpstreams(failure, failure);
        const logs = captureLogs();
        const response = await searchAddress(query);
        const body = await response.text();

        expect(response.status).toBe(502);
        expect(body).not.toContain("Hauptstraße");
        expect(logOutput(logs)).toContain('"event":"address_search_unavailable","service":"openplz"');
        expect(logOutput(logs)).toContain('"event":"address_search_unavailable","service":"photon"');
        expect(logOutput(logs)).not.toContain("Hauptstr");
        expect(logOutput(logs)).not.toContain("Dinslaken");
      },
    );

    test("rejects short queries and missing sessions without echoing the query", async () => {
      setAddressFetcher(async () => {
        throw new Error("must not be called");
      });
      const logs = captureLogs();
      const short = await searchAddress("Ha");
      expect(short.status).toBe(422);
      expect(await short.text()).not.toContain('Ha"');
      expect((await searchAddress(query, {})).status).toBe(401);
      expect(logOutput(logs)).not.toContain("Hauptstraße");
    });
  });

  test("rejects MCP OAuth bearer tokens", async () => {
    const authorization = `Bearer ${await accessToken()}`;
    const mcp = await request("/mcp", {
      method: "POST",
      headers: {
        authorization,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(mcp.status).toBe(200);

    expect((await request("/api/v1/profile", { headers: { authorization } })).status).toBe(401);
    expect((await putProfile(profile, { authorization })).status).toBe(401);
    expect(providerCalls).toHaveLength(0);
    expect((await request("/api/v1/profile/finanzaemter", { headers: { authorization } })).status).toBe(401);
  });
});

test("rejects ambiguous periods and server metadata before external checks", async () => {
  ericDown = true;
  try {
    const result = await putProfile({ ...profile, adressen: [...profile.adressen, { id: "second" }] });
    expect(result.status).toBe(422);
    expect(await result.json()).toMatchObject({ errors: [{ path: "adressen.0.bis" }, { path: "adressen.1.bis" }] });
    expect((await putProfile({ ...profile, legacyWohnortId: "spoof" })).status).toBe(422);
    expect((await putProfile({ ...profile, legacy_wohnort_id: "spoof" })).status).toBe(422);
    expect(providerCalls).toHaveLength(0);
  } finally {
    ericDown = false;
  }
});

test("decodes encrypted legacy drafts without writing and reuses their route after repair", async () => {
  const { adressen, ...rest } = profile;
  const { id: _, ...adresse } = adressen[0]!;
  const aad = `profiles:${userId}`;
  const headers = { cookie };
  const get = async () => (await request("/api/v1/profile", { headers })).json();
  const read = () => database.query.profiles.findFirst({ where: (row, { eq }) => eq(row.userId, userId) }).sync()!;
  const legacy = (extra: object) =>
    database.$client.run("update profiles set data_enc=? where user_id=?", [
      seal(JSON.stringify({ ...rest, adresse, ...extra }), DATA_KEY!, aad),
      userId,
    ]);
  saveProfile(userId, profile);
  legacy({});
  expect(await get()).toMatchObject({
    legacyWohnortId: "aktuell",
    profile: { adressen: [{ ...adresse, id: "aktuell" }] },
  });
  await putProfile(profile);
  const {
    commute_distances: [{ fingerprint }],
  } = JSON.parse(Buffer.from(open(read().dataEnc, DATA_KEY!, aad)).toString());
  providerCalls.length = 0;
  legacy({
    fruehere_adressen: [{ id: "draft" }, { id: "aktuell", bis: "2024-06-30" }, { id: "first", bis: "2024-02-29" }],
    commute_distances: [{ fingerprint, km: 12, staette_id: "staette-1" }],
  });
  const before = read();
  const rows = [
    { id: "first", bis: "2024-02-29" },
    { id: "aktuell", von: "2024-03-01", bis: "2024-06-30" },
    { ...adresse, id: "aktuell-2", von: "2024-07-01" },
  ];
  const expected = {
    legacyWohnortId: "aktuell-2",
    profile: { ...rest, adressen: [...rows, { id: "draft" }] },
    commuteDistances: [{ ...distance, wohnort_id: "aktuell-2" }],
  };
  expect(await get()).toEqual(expected);
  expect(await get()).toEqual(expected);
  expect(read()).toEqual(before);
  expect((await getProfileStatus(userId)).wohnorte?.map((row) => row.id)).toEqual(["first", "aktuell", "aktuell-2"]);
  const saved = await putProfile({ ...rest, adressen: rows });
  expect(await saved.json()).toMatchObject({
    legacyWohnortId: "aktuell-2",
    commuteDistances: expected.commuteDistances,
  });
  const replacement = { ...adresse, id: "new-home" };
  const moved = await putProfile({ ...rest, adressen: [replacement] });
  expect(await moved.json()).toMatchObject({
    profile: { adressen: [replacement] },
    legacyWohnortId: "aktuell-2",
    commuteDistances: [{ ...distance, wohnort_id: replacement.id }],
  });
  expect(await get()).toMatchObject({ legacyWohnortId: "aktuell-2" });
  expect(providerCalls).toHaveLength(0);
  database.$client.run("delete from profiles where user_id = ?", [userId]);
});
