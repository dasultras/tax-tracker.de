import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import type { Profile } from "@tax-tracker/shared/contracts/profile";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { oauthClient, oauthClientResource, oauthResource } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { app } from "../app";
import { auth, mcpResource } from "../auth";
import { database } from "../db";
import { setEricFetcher } from "../services/eric";
import { saveProfile } from "../services/profile";

const { API_URL, DATABASE_PATH } = parseEnv(process.env);
const clientId = "validation-test-client";
const redirectUri = "https://example.com/callback";
const path = "/api/v1/years/2022";
const invalidIban = "DE00000000000000000000";
const profile: Profile = {
  person: { idnr: "86095742719", name: "Prüfname", vorname: "Testperson", geburtsdatum: "1991-03-12" },
  adresse: { strasse: "Musterallee", hausnr: "642", plz: "46535", ort: "Dinslaken" },
  telefon: "02064 123789",
  bufa: "5101",
  stnr13: "5101012345678",
  bank: { iban: invalidIban, keine: false },
  religion: [],
  staetten: [{ id: "reference-workplace", label: "Testbüro", strasse: "Probeweg 13", plz: "46537", ort: "Hiesfeld" }],
};
const profilePlaintext = [
  invalidIban,
  profile.person.idnr!,
  profile.stnr13!,
  profile.person.name,
  profile.person.vorname,
  profile.person.geburtsdatum,
  profile.adresse.strasse,
  profile.adresse.hausnr,
  profile.adresse.plz!,
  profile.adresse.ort,
  profile.telefon!,
  profile.bufa,
  profile.staetten[0]!.strasse,
  profile.staetten[0]!.ort,
  profile.staetten[0]!.plz,
];
const equipment = {
  kind: "n.sonstige",
  titel: "Kontoführung",
  herkunft: "nutzer",
  via: "web",
  payload: { betrag_cent: 1600, art: "kontofuehrung" },
};
let userId: string;
let cookie: string;
let sessionId: string;
let ownsUser = false;

function request(pathname: string, init?: RequestInit) {
  return app.handle(new Request(new URL(pathname, API_URL).href, init));
}

function yearRequest(suffix: string, method = "GET", body?: object) {
  return request(path + suffix, {
    method,
    headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function entryId(response: Response): Promise<string> {
  const body = await response.json();
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "string") {
    throw new Error("Missing entry ID");
  }
  return body.id;
}

beforeAll(async () => {
  if (DATABASE_PATH !== ":memory:") throw new Error("Validation tests require an in-memory database");
  migrateDatabase(database);
  const { internalAdapter, authCookies, secret } = await auth.$context;
  const email = "mcp@tax-tracker.local";
  const existing = (await internalAdapter.findUserByEmail(email))?.user;
  const user =
    existing ??
    (await internalAdapter.createUser({ email, name: "Validation fixture", emailVerified: true }, { method: "oauth" }));
  if (!user) throw new Error("Missing test user");
  userId = user.id;
  ownsUser = !existing;
  const session = await internalAdapter.createSession(userId);
  if (!session) throw new Error("Missing test session");
  sessionId = session.id;
  cookie = `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${await makeSignature(session.token, secret)}`)}`;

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
      name: "Validation fixture",
    })
    .run();
  database.insert(oauthClientResource).values({ id: clientId, clientId, resourceId: mcpResource }).run();
});

beforeEach(() => {
  database.$client.run(
    "delete from submissions where tax_year_id in (select id from tax_years where user_id = ? and jahr = 2022)",
    [userId],
  );
  database.$client.run("delete from tax_years where user_id = ? and jahr = 2022", [userId]);
  database.$client.run("delete from profiles where user_id = ?", [userId]);
});

afterAll(() => {
  setEricFetcher(fetch);
  database.$client.run(
    "delete from submissions where tax_year_id in (select id from tax_years where user_id = ? and jahr = 2022)",
    [userId],
  );
  database.$client.run("delete from tax_years where user_id = ? and jahr = 2022", [userId]);
  database.$client.run("delete from profiles where user_id = ?", [userId]);
  database.$client.run("delete from oauth_client where id = ?", [clientId]);
  database.$client.run("delete from session where id = ?", [sessionId]);
  if (ownsUser) database.$client.run("delete from user where id = ?", [userId]);
});

test("requires a saved profile and reports the draft for a year that does not exist yet", async () => {
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "entwurf",
    hasProfile: false,
    submission: null,
  });
  expect((await yearRequest("/validate", "POST")).status).toBe(422);
  expect((await yearRequest("/preview.pdf")).status).toBe(422);
  expect((await yearRequest("")).status).toBe(404);
  expect((await request("/api/v1/years/2026/validation", { headers: { cookie } })).status).toBe(422);
});

test("records a successful ELSTER check with hints and invalidates it after an entry changes", async () => {
  saveProfile(userId, { ...profile, bank: { keine: true } });
  setEricFetcher(async (incoming) => {
    expect(new URL(incoming.url).pathname).toBe("/validate");
    expect(await incoming.json()).toMatchObject({ datenartVersion: "ESt_2022", preview: false, pruefeHinweise: true });
    return Response.json({
      code: 610001003,
      valid: false,
      fehler: [],
      hinweise: [{ art: "hinweis", text: "Hinweis", fehlerId: "101100181" }],
    });
  });
  const entry = await yearRequest("/entries", "POST", equipment);
  expect(entry.status).toBe(200);
  const id = await entryId(entry);
  expect(await (await yearRequest("")).json()).toMatchObject({ status: "entwurf" });
  const checked = await yearRequest("/validate", "POST");
  expect(checked.status).toBe(200);
  expect(await checked.json()).toMatchObject({
    valid: true,
    status: "geprueft",
    submission: { stale: false, mode: "validiere", ticket: expect.stringMatching(/^[0-9a-f]{32}$/) },
  });
  const row = database.query.submissions.findFirst().sync();
  expect(row).toMatchObject({ eingabenSha256: expect.stringMatching(/^[0-9a-f]{64}$/), ericCode: 610001003 });
  expect(await (await yearRequest("")).json()).toMatchObject({ status: "geprueft" });
  expect(
    (await yearRequest(`/entries/${id}`, "PUT", { ...equipment, payload: { ...equipment.payload, betrag_cent: 3600 } }))
      .status,
  ).toBe(200);
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "entwurf",
    submission: { stale: true },
  });
  expect(await (await yearRequest("")).json()).toMatchObject({ status: "entwurf" });
});

test("never emits raw ERiC free text (including formatted Class B values on Class C rules) before storage", async () => {
  saveProfile(userId, profile);
  const entry = await yearRequest("/entries", "POST", equipment);
  const id = await entryId(entry);
  const spacedIban = invalidIban.replace(/(.{4})/g, "$1 ").trim();
  const secrets = `${profilePlaintext.join(" / ")} / ${spacedIban}`;
  setEricFetcher(async (incoming) => {
    expect(await incoming.json()).toMatchObject({ xml: expect.stringContaining(invalidIban) });
    return Response.json({
      code: 610001002,
      fehler: [
        {
          art: "fehler",
          feldidentifikator: "/ESt1A[1]/Allg[1]/BV[1]/E0102102[1]",
          fehlerId: "ungueltigeIBAN",
          vordruckZeilennummer: "31",
          text: `Original Bank ${secrets}`,
        },
        { art: "fehler", fehlerId: "ungueltigeSteuernummer", text: `Original Vorsatz ${secrets}` },
        {
          art: "fehler",
          feldidentifikator: "/N[0]/Wk[0]/Weitere_Wk[0]/Sonst[0]/E0205406[0]",
          text: `Original Weitere Werbungskosten ${secrets}`,
        },
        { art: "fehler", text: `Original Unbekannt ${secrets}` },
      ],
      hinweise: [],
    });
  });
  const checked = await yearRequest("/validate", "POST");
  expect(checked.status).toBe(200);
  const body = await checked.text();
  const stored = database.$client
    .query<{ meldungen: string }, [string]>(
      "select meldungen from submissions where tax_year_id in (select id from tax_years where user_id = ?1 and jahr = 2022)",
    )
    .get(userId)?.meldungen;
  expect(stored).toBeDefined();
  const reload = await (await yearRequest("/validation")).text();
  for (const messageData of [
    JSON.stringify(JSON.parse(body).submission.meldungen),
    stored!,
    JSON.stringify(JSON.parse(reload).submission.meldungen),
  ]) {
    for (const secret of [...profilePlaintext, spacedIban]) {
      if (/^\d+$/.test(secret) && secret.length < 6) {
        for (const { text } of JSON.parse(messageData)) expect(text).not.toContain(secret);
      } else {
        expect(messageData).not.toContain(secret);
      }
    }
    expect(messageData).not.toContain("Original");
    expect(messageData).toContain("Betrag der weiteren Werbungskosten");
  }
  for (const data of [body, reload]) {
    for (const secret of [
      invalidIban,
      profile.person.idnr!,
      profile.stnr13!,
      profile.person.name,
      profile.adresse.strasse,
    ]) {
      expect(data).not.toContain(secret);
    }
  }
  const preview = await yearRequest("/preview.pdf");
  expect(preview.status).toBe(422);
  expect(await preview.text()).not.toContain(invalidIban);
  expect(JSON.parse(body)).toMatchObject({
    valid: false,
    status: "entwurf",
    submission: {
      meldungen: [
        { fehlerId: "ungueltigeIBAN", ref: { profile: "bank.iban" } },
        { ref: { profile: "stnr13" } },
        { ref: { entryIds: [id] } },
        { ref: null },
      ],
    },
  });
});

test("streams an inline RAM PDF only to a web session, including when a caller holds a valid MCP token", async () => {
  saveProfile(userId, { ...profile, bank: { keine: true } });
  setEricFetcher(async (incoming) => {
    expect(await incoming.json()).toMatchObject({ datenartVersion: "ESt_2022", preview: true, pruefeHinweise: false });
    return Response.json({
      code: 0,
      fehler: [],
      hinweise: [],
      pdfBase64: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"),
    });
  });
  const pdf = await yearRequest("/preview.pdf");
  expect(pdf.status).toBe(200);
  expect(pdf.headers.get("content-type")).toBe("application/pdf");
  expect(pdf.headers.get("content-disposition")).toBe('inline; filename="tax-tracker-vorschau-2022.pdf"');
  expect(pdf.headers.get("cache-control")).toBe("no-store");
  expect(await pdf.text()).toStartWith("%PDF-");
  expect(database.query.submissions.findFirst().sync()).toBeUndefined();

  const verifier = "tax-validation-pdf-test-verifier-01234567890123456789";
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
  expect(code).toBeTruthy();
  const exchange = await request("/api/auth/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code: code!,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      resource: mcpResource,
    }),
  });
  expect(exchange.status).toBe(200);
  const token = await exchange.json();
  if (!token || typeof token !== "object" || !("access_token" in token) || typeof token.access_token !== "string") {
    throw new Error("Missing MCP access token");
  }
  const blocked = await Promise.all(
    (
      [
        ["/preview.pdf", "GET"],
        ["/validation", "GET"],
        ["/validate", "POST"],
      ] as const
    ).map(([suffix, method]) =>
      request(path + suffix, { method, headers: { authorization: `Bearer ${token.access_token}` } }),
    ),
  );
  expect(blocked.map(({ status }) => status)).toEqual([401, 401, 401]);
});
