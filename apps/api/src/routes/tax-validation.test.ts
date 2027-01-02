import { afterAll, afterEach, beforeAll, beforeEach, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import {
  UNCONFIRMED_ERIC_CODE,
  USER_CONFIRMED_ERIC_CODE,
  USER_NOT_RECEIVED_ERIC_CODE,
} from "@tax-tracker/shared/contracts/certificate";
import type { Profile } from "@tax-tracker/shared/contracts/profile";
import { mcpStatusScope, mcpTaxReadScope } from "@tax-tracker/shared/contracts/health";
import { defaultAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { entries, submissions } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import {
  captureLogs,
  createSession,
  insertCertificate,
  logOutput,
  mcpAccessToken,
  memoryDocumentStorage,
  pin,
  registerMcpClient,
  request,
  responseString,
  sealed,
  useTestDatabase,
} from "../test-support";
import { Elysia } from "elysia";
import { auth } from "../auth";
import { database } from "../db";
import { acknowledgeEricNotice } from "../services/eric-notice";
import { setEricFetcher } from "../services/eric";
import { addAusnahme } from "../services/kalender";
import { saveProfile, sealSubmissionProfile } from "../services/profile";
import { getValidation, resolveHerstellerId } from "../services/tax-validation";
import { ensureTaxYear, submittingTaxYears, upsertTaxYear } from "../services/tax-years";
import { createDocumentRoutes } from "./documents";
import { createTaxValidationRoutes } from "./tax-validation";

useTestDatabase();

const { API_URL } = parseEnv(process.env);
const clientId = "validation-test-client";
const redirectUri = "https://example.com/callback";
const path = "/api/v1/years/2022";
const invalidIban = "DE00000000000000000000";
const profile: Profile = {
  person: { idnr: "86095742719", name: "Prüfname", vorname: "Testperson", geburtsdatum: "1991-03-12" },
  adressen: [{ id: "home", strasse: "Musterallee", hausnr: "642", plz: "46535", ort: "Dinslaken" }],
  telefon: "02064 123789",
  bufa: "5101",
  stnr13: "5101012345678",
  bank: { iban: invalidIban, keine: false },
  religion: [],
  staetten: [
    {
      id: "reference-workplace",
      label: "Testbüro",
      strasse: "Probeweg 13",
      plz: "46537",
      ort: "Hiesfeld",
      von: "2020-01-01",
    },
  ],
};
const profilePlaintext = [
  invalidIban,
  profile.person.idnr!,
  profile.stnr13!,
  profile.person.name,
  profile.person.vorname,
  profile.person.geburtsdatum,
  profile.adressen[0]!.strasse,
  profile.adressen[0]!.hausnr,
  profile.adressen[0]!.plz!,
  profile.adressen[0]!.ort,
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
const objects = new Map<string, Uint8Array>();
const storage = memoryDocumentStorage(objects);
const testApp = new Elysia().use(createTaxValidationRoutes(storage)).use(createDocumentRoutes(storage));
const protocolPdf = "%PDF-1.4\nELSTER Übertragungsprotokoll\n%%EOF";
let userId: string;
let cookie: string;

function yearRequest(suffix: string, method = "GET", body?: object, headers?: Record<string, string>) {
  return request(path + suffix, {
    method,
    headers: { cookie, ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const saveBeruf = () => upsertTaxYear(userId, 2022, { ...defaultAngaben, beruf: "Entwicklung" });
// WHY: the regular way is closed for a transmitted year.
const removeBeruf = () =>
  database.$client.run("update tax_years set angaben = ? where user_id = ?", [JSON.stringify(defaultAngaben), userId]);

async function entryId(response: Response): Promise<string> {
  return responseString(await response.json(), "id");
}

beforeAll(async () => {
  const session = await createSession("mcp@tax-tracker.local", "Validation fixture");
  userId = session.user.id;
  cookie = session.cookie;
  acknowledgeEricNotice(userId);
  registerMcpClient(clientId, redirectUri, {
    scopes: [mcpStatusScope, mcpTaxReadScope],
    skipConsent: true,
    name: "Validation fixture",
  });
});

beforeEach(() => {
  objects.clear();
});

afterEach(() => mock.restore());

afterAll(() => {
  setEricFetcher(fetch);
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
  expect((await request("/api/v1/years/2027/validation", { headers: { cookie } })).status).toBe(422);
});

test("unlocks filing at midnight in Germany without blocking local validation", async () => {
  try {
    setSystemTime(new Date("2026-12-31T22:59:59Z"));
    const view = await getValidation(userId, 2026);
    expect(view.filingBlocked).toContain("1. Januar 2027");
    expect(view.serverMeldungen.fehler.some(({ text }) => text.includes("1. Januar 2027"))).toBe(false);
    setSystemTime(new Date("2026-12-31T23:00:00Z"));
    expect((await getValidation(userId, 2026)).filingBlocked).toBeNull();
  } finally {
    setSystemTime();
  }
});

test("keeps the validation hash stable across year and profile states with prior depreciation", async () => {
  saveProfile(userId, profile);
  database
    .insert(entries)
    .values({
      id: "desk",
      taxYearId: ensureTaxYear(userId, 2022).id,
      kind: "n.arbeitsmittel",
      titel: "Schreibtisch",
      datum: "2022-01-10",
      payload: { betrag_cent: 120_000, ust_pct: 19, beruflicher_anteil_pct: 100, nutzungsdauer_jahre: 3 },
      herkunft: "beleg",
      via: "web",
    })
    .run();
  const missing = await getValidation(userId, 2023);
  const existing = await currentHash();
  saveProfile(userId, { ...profile, person: {} });
  const incomplete = await currentHash();
  expect(missing.eingabenSha256).toBe("1f09a3ce6d3a8b5bea473066bebc6a57aadd472e5af87716d23ba10308a412ac");
  expect(existing).toBe("1f7a0a2b9d597552399531a95f7b03db551fcd172e8011b1211ecf0e31017984");
  expect(incomplete).toBe("400574ced68c8d0bf51b56abd193db6cde8f8d5b5f417f28093c999051f30150");
});

test("records a successful ELSTER check with hints and invalidates it after an entry changes", async () => {
  saveProfile(userId, { ...profile, bank: { keine: true } });
  saveBeruf();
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
  const body: unknown = await entry.json();
  if (
    !body ||
    typeof body !== "object" ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !("updatedAt" in body) ||
    typeof body.updatedAt !== "string"
  ) {
    throw new Error("Missing entry ID or timestamp");
  }
  const { id, updatedAt } = body;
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
    (
      await yearRequest(
        `/entries/${id}`,
        "PUT",
        { ...equipment, payload: { ...equipment.payload, betrag_cent: 3600 } },
        { "x-expected-updated-at": updatedAt },
      )
    ).status,
  ).toBe(200);
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "entwurf",
    submission: { stale: true },
  });
  expect(await (await yearRequest("")).json()).toMatchObject({ status: "entwurf" });
});

test("keeps the active row index for a street path and an omitted postcode field", async () => {
  saveProfile(userId, {
    ...profile,
    adressen: [
      { ...profile.adressen[0]!, bis: "2022-04-01" },
      { id: "active", strasse: "Rue de Test", hausnr: "5", ort: "Brüssel", staat: "Belgien" },
    ],
  });
  setEricFetcher(async () =>
    Response.json({
      code: 610001002,
      fehler: [
        { art: "fehler", feldidentifikator: "/ESt1A[1]/Allg[1]/A[1]/E0101104[1]", text: "Rue de Test" },
        { art: "fehler", feldkennung: "E0100601", text: "Brüssel" },
      ],
      hinweise: [],
    }),
  );
  expect((await yearRequest("/validate", "POST")).status).toBe(200);
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    submission: { meldungen: [{ ref: { profile: "adressen.1.strasse" } }, { ref: { profile: "adressen.1.plz" } }] },
  });
});

test("never emits raw ERiC free text (including formatted Class B values on Class C rules) before storage", async () => {
  saveProfile(userId, profile);
  saveBeruf();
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
        {
          art: "fehler",
          feldidentifikator: "/Vorsatz[1]/StNr[1]",
          fehlerId: "ungueltigeSteuernummer",
          text: `Original Vorsatz ${secrets}`,
        },
        {
          art: "fehler",
          feldidentifikator: "/N[0]/Wk[0]/Weitere_Wk[0]/Sonst[0]/E0205406[0]",
          text: `Original Weitere Werbungskosten ${secrets}`,
        },
        { art: "fehler", fehlerId: "10010", text: `Original Steuernummer ${secrets}` },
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
      profile.adressen[0]!.strasse,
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
        {
          fehlerId: "ungueltigeIBAN",
          text: "ELSTER meldet einen Fehler zu „IBAN“ (ungueltigeIBAN) in Zeile 31.",
          ref: { profile: "bank.iban" },
          label: "IBAN",
        },
        {
          fehlerId: "ungueltigeSteuernummer",
          text: "ELSTER meldet einen Fehler zu „Steuernummer“ (ungueltigeSteuernummer).",
          ref: { profile: "stnr13" },
        },
        { ref: { entryIds: [id] } },
        { text: "ELSTER meldet einen Fehler zu „Steuernummer“ (10010).", ref: { profile: "stnr13" } },
        { ref: null },
      ],
    },
  });
});

test("streams an inline RAM PDF only to a web session, including when a caller holds a valid MCP token", async () => {
  saveProfile(userId, { ...profile, bank: { keine: true } });
  saveBeruf();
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

  const token = { access_token: await mcpAccessToken(cookie, clientId, redirectUri) };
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

async function currentHash(): Promise<string> {
  const view: unknown = await (await yearRequest("/validation")).json();
  return view && typeof view === "object" && "eingabenSha256" in view && typeof view.eingabenSha256 === "string"
    ? view.eingabenSha256
    : "0".repeat(64);
}

async function submit(body: object, headers: Record<string, string> = { cookie }) {
  return testApp.handle(
    new Request(new URL(`${path}/submit`, API_URL).href, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ eingabenSha256: await currentHash(), ...body }),
    }),
  );
}

type SubmitReply = { code: number; fehler?: object[]; transferticket?: string; returncodeTH?: string; pdf?: boolean };

function mockSubmit(reply: SubmitReply | ((body: Record<string, unknown>) => Promise<Response>)) {
  const requests: Array<Record<string, unknown>> = [];
  setEricFetcher(async (incoming) => {
    expect(new URL(incoming.url).pathname).toBe("/submit");
    const body = (await incoming.json()) as Record<string, unknown>;
    requests.push(body);
    if (typeof reply === "function") return reply(body);
    return Response.json({
      code: reply.code,
      codeName: "MOCK",
      valid: reply.code === 0,
      fehler: reply.fehler ?? [],
      hinweise: [],
      telenummer: "TN-4711",
      ...(reply.transferticket ? { transferticket: reply.transferticket } : {}),
      ...(reply.returncodeTH ? { returncodeTH: reply.returncodeTH } : {}),
      fehlertextTH: `Serverfehler mit Ordnungsbegriff ${profile.stnr13}`,
      ndhXml: `<Ordnungsbegriff>${profile.stnr13}</Ordnungsbegriff>`,
      ...(reply.pdf ? { pdfBase64: Buffer.from(protocolPdf).toString("base64") } : {}),
    });
  });
  return requests;
}

async function readyYear() {
  saveProfile(userId, { ...profile, bank: { keine: true } });
  saveBeruf();
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(200);
}

test("blocks both send modes without the current ERiC notice before any submission is recorded", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId);
  const requests = mockSubmit({ code: 0 });
  database.$client.run("update eric_notice_acknowledgements set version = ? where user_id = ?", ["previous", userId]);
  try {
    const responses = await Promise.all(
      ["sende_test", "sende"].map((mode) => submit({ mode, certificateId: certificate.id, pin, confirmed: true })),
    );
    expect(responses.map(({ status }) => status)).toEqual([403, 403]);
    expect(requests).toEqual([]);
    expect(
      database.$client
        .query(
          "select id from submissions where tax_year_id in (select id from tax_years where user_id = ? and jahr = 2022)",
        )
        .all(userId),
    ).toEqual([]);
  } finally {
    acknowledgeEricNotice(userId);
  }
});

test("sends a test transmission with the sealed certificate, archives the protocol encrypted and keeps the year writable", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId, { test: true });
  const requests = mockSubmit({ code: 0, transferticket: "et0123456789", pdf: true });

  const response = await submit({ mode: "sende_test", certificateId: certificate.id, pin, confirmed: true });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = (await response.json()) as { submission: { protokollDocumentId: string } };
  const { protokollDocumentId } = body.submission;
  expect(body).toMatchObject({
    status: "entwurf",
    valid: true,
    submission: {
      mode: "sende_test",
      datenart: "ESt_2022",
      ericCode: 0,
      telenummer: "TN-4711",
      transferticket: "et0123456789",
      protokollDocumentId: expect.any(String),
      valid: true,
      stale: false,
    },
  });
  expect(requests).toEqual([
    {
      xml: expect.stringContaining("<Testmerker>700000004</Testmerker>"),
      datenartVersion: "ESt_2022",
      pfxEncBase64: sealed.toString("base64"),
      pin,
      userId,
    },
  ]);
  expect(String(requests[0]!.xml)).toContain("<HerstellerID>12345</HerstellerID>");

  const [storedPdf] = [...objects.values()];
  expect(Buffer.from(storedPdf!).includes("%PDF-")).toBe(false);
  const content = await testApp.handle(
    new Request(new URL(`/api/v1/documents/${protokollDocumentId}/content`, API_URL).href, { headers: { cookie } }),
  );
  expect(await content.text()).toBe(protocolPdf);
  expect(content.headers.get("content-disposition")).toContain("elster-protokoll-2022-sende_test-");
  expect(database.query.documents.findFirst().sync()).toMatchObject({ klasse: "B", mime: "application/pdf" });
  const removal = await testApp.handle(
    new Request(new URL(`/api/v1/documents/${protokollDocumentId}`, API_URL).href, {
      method: "DELETE",
      headers: { cookie },
    }),
  );
  expect(removal.status).toBe(409);

  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "entwurf",
    transmission: null,
    testTransmission: {
      mode: "sende_test",
      transferticket: "et0123456789",
      telenummer: "TN-4711",
      protokollDocumentId,
    },
  });
  const hash = await currentHash();
  saveProfile(userId, { ...profile, staetten: [] });
  expect(await currentHash()).not.toBe(hash);
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(200);
});

test("does not report an earlier success after a test transmission loses its connection", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const input = { mode: "sende_test", certificateId: insertCertificate(userId).id, pin, confirmed: true };
  mockSubmit({ code: 0, pdf: true });
  expect((await submit(input)).status).toBe(200);
  mockSubmit(async () => {
    throw new Error("Connection reset");
  });
  expect((await submit(input)).status).toBe(502);
  expect(await getValidation(userId, 2022)).toMatchObject({ testTransmission: null, unconfirmedTransmission: null });
  expect(await mcpYear("get_year_status")).not.toContain("Testübermittlung erfolgreich");
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(200);
});

test("rejects unusable submissions before calling ELSTER", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  const requests = mockSubmit({ code: 0 });
  const personal = insertCertificate(userId);
  const valid = { mode: "sende", certificateId: personal.id, pin, confirmed: true };
  expect((await submit(valid)).status).toBe(422);

  await readyYear();
  const testCertificate = insertCertificate(userId, { test: true });
  const expired = insertCertificate(userId, { validUntil: "20200101000000Z" });
  const { internalAdapter } = await auth.$context;
  const email = "alice@tax-tracker.local";
  const existing = (await internalAdapter.findUserByEmail(email))?.user;
  const other =
    existing ?? (await internalAdapter.createUser({ email, name: "Other", emailVerified: true }, { method: "oauth" }));
  const foreign = insertCertificate(other!.id);
  const cases: Array<[object, number]> = [
    [{ ...valid, certificateId: testCertificate.id }, 422],
    [{ ...valid, certificateId: expired.id }, 422],
    [{ ...valid, certificateId: "missing" }, 404],
    [{ ...valid, certificateId: foreign.id }, 403],
    [{ ...valid, confirmed: false }, 422],
    [{ ...valid, mode: "validiere" }, 422],
  ];
  const statuses = await Promise.all(cases.map(async ([body]) => (await submit(body)).status));
  expect(statuses).toEqual(cases.map(([, expected]) => expected));
  const blocked = await submit({ ...valid, certificateId: testCertificate.id });
  expect(await blocked.json()).toEqual({ message: expect.stringContaining("Testzertifikat") });

  delete process.env.ERIC_HERSTELLER_ID;
  expect((await submit(valid)).status).toBe(503);
  process.env.ERIC_HERSTELLER_ID = "99999";
  expect((await submit(valid)).status).toBe(503);
  process.env.ERIC_HERSTELLER_ID = "12345";

  const invalidPin = await request(`${path}/submit`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ ...valid, pin: "pinü-geheim" }),
  });
  expect(invalidPin.status).toBe(422);
  expect(await invalidPin.text()).not.toContain("pinü-geheim");
  const mcpToken = await mcpAccessToken(cookie, clientId, redirectUri, [mcpStatusScope, mcpTaxReadScope]);
  expect((await submit(valid, { authorization: `Bearer ${mcpToken}` })).status).toBe(401);
  expect(requests).toEqual([]);
  database.$client.run("delete from certificates where id = ?", [foreign.id]);
  if (!existing) database.$client.run("delete from user where id = ?", [other!.id]);
});

test("attributes amounts and quantities to the ELSTER fields that receive them", async () => {
  await readyYear();
  const examples = [
    { ...equipment, kind: "kap.ohne_abzug", payload: { quelle_label: "Broker", inland: false, ertraege_cent: 12_300 } },
    { ...equipment, kind: "est1a.lohnersatz", payload: { ausland: true, betrag_cent: 22_055 } },
    { ...equipment, kind: "n.reise", payload: { tage: 1, fahrtkosten_cent: 1001, erstattung_cent: 100 } },
    { ...equipment, kind: "n.verpflegung", payload: { tage_8h: 2, tage_anab: 0, tage_24h: 0 } },
    { ...equipment, kind: "vor.kv_meldung", payload: { kv_basis_cent: 20_000, pv_cent: 5000 } },
    {
      ...equipment,
      kind: "lstb",
      payload: {
        arbeitgeber_label: "AG",
        steuerklasse: 6,
        brutto_cent: 888_888,
        lohnsteuer_cent: 100_000,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 0,
        rv_ag_cent: 0,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    },
  ];
  const responses = await Promise.all(examples.map((entry) => yearRequest("/entries", "POST", entry)));
  expect(responses.map(({ status }) => status)).toEqual(examples.map(() => 200));
  const view: unknown = await (await yearRequest("/validation")).json();
  if (!view || typeof view !== "object" || !("herleitung" in view) || !Array.isArray(view.herleitung)) {
    throw new Error("Missing ELSTER field breakdown");
  }
  const { herleitung } = view;
  expect(herleitung).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ feldkennung: "E1901702", betragCent: 12_300 }),
      expect.objectContaining({ feldkennung: "E0103910", betragCent: 22_000 }),
      expect.objectContaining({ feldkennung: "E0205518", betragCent: 1100 }),
      expect.objectContaining({ feldkennung: "E0205201", wert: 2, einheit: "tage" }),
      expect.objectContaining({ feldkennung: "E0200203", betragCent: 888_800 }),
    ]),
  );
  for (const feldkennung of ["E1900701", "E0104801", "E2001203", "E0200201"]) {
    expect(herleitung).not.toContainEqual(expect.objectContaining({ feldkennung }));
  }
});

test("blocks preview and submission without an occupation but never flags a transmitted year", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const input = { mode: "sende", certificateId: insertCertificate(userId).id, pin, confirmed: true };
  removeBeruf();
  const requests = mockSubmit({ code: 0 });
  expect((await yearRequest("/preview.pdf")).status).toBe(422);
  expect((await submit(input)).status).toBe(422);
  expect(requests).toEqual([]);
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    serverMeldungen: { fehler: [{ code: "beruf-fehlt", ref: { angabe: "beruf" } }] },
  });

  saveBeruf();
  expect((await submit(input)).status).toBe(200);
  removeBeruf();
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "uebermittelt",
    serverMeldungen: { fehler: [] },
  });
});

test.each(["validiere", "sende_test"] as const)("requires a fresh check after an outdated %s", async (mode) => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  database
    .insert(submissions)
    .values({
      taxYearId: ensureTaxYear(userId, 2022).id,
      mode,
      datenart: "ESt_2022",
      eingabenSha256: "0".repeat(64),
      ticket: "1".repeat(32),
      ericCode: 0,
      meldungen: [],
    })
    .run();
  const input = { mode: "sende", certificateId: insertCertificate(userId).id, pin, confirmed: true };
  const requests = mockSubmit({ code: 0 });
  const blocked = await submit(input);
  expect(blocked.status).toBe(409);
  expect(await blocked.json()).toMatchObject({ message: expect.stringContaining("erneut mit ELSTER") });
  expect(requests).toEqual([]);

  setEricFetcher(async () => Response.json({ code: 0, fehler: [], hinweise: [] }));
  expect((await yearRequest("/validate", "POST")).status).toBe(200);
  mockSubmit({ code: 0, transferticket: "et0123456789" });
  expect((await submit(input)).status).toBe(200);
  database.$client.run("update submissions set eingaben_sha256 = ?", ["0".repeat(64)]);
  expect(await getValidation(userId, 2022)).toMatchObject({
    status: "uebermittelt",
    transmission: { transferticket: "et0123456789" },
  });
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(409);
});

test("rejects a changed declaration before submitting to ELSTER", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId);
  const requests = mockSubmit({ code: 0 });
  const eingabenSha256 = await currentHash();
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(200);
  const response = await submit({ mode: "sende", certificateId: certificate.id, pin, confirmed: true, eingabenSha256 });
  expect(response.status).toBe(409);
  expect(requests).toEqual([]);
  expect(database.query.submissions.findMany().sync()).toEqual([]);
});

test("maps a wrong PIN to a safe error without storing a submission", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId);
  mockSubmit(async () => Response.json({ error: "Invalid certificate or PIN" }, { status: 422 }));
  const response = await submit({ mode: "sende", certificateId: certificate.id, pin: "falsch", confirmed: true });
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ message: "Zertifikat oder Passwort stimmt nicht." });
  expect(database.query.submissions.findMany().sync()).toEqual([]);
});

test("keeps the submitted commute and private labels after a workplace is removed", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  saveProfile(userId, profile);
  saveBeruf();
  const { id: staette_id, label } = profile.staetten[0]!;
  const { id } = addAusnahme(userId, { art: "fahrt", staette_id, ab: "2022-01-03", bis: "2022-01-03" });
  try {
    expect(
      (
        await yearRequest("/entries", "POST", {
          ...equipment,
          titel: label,
          kind: "n.wege",
          payload: { staette_id, km: 10, km_pkw: 10, km_sammel: 0, km_oepnv: 0 },
        })
      ).status,
    ).toBe(200);
    const hash = await currentHash();
    mockSubmit({ code: 0 });
    const sent = await submit({ mode: "sende", certificateId: insertCertificate(userId).id, pin, confirmed: true });
    expect(await sent.json()).toMatchObject({ valid: true });
    saveProfile(userId, { ...profile, staetten: [] });
    expect(await currentHash()).toBe(hash);
    const calendar = await mcpYear("get_kalender");
    const event = calendar.split("\n").find((line) => line.startsWith("data: "));
    expect(JSON.parse(event?.slice(6) ?? calendar)).toMatchObject({
      result: {
        structuredContent: { strecken: [{ tage: 1 }] },
        _meta: {
          staetten: [{ id: staette_id, name: "Stätte 1" }],
          tage: expect.arrayContaining([expect.objectContaining({ datum: "2022-01-03", art: "fahrt" })]),
        },
      },
    });
    expect(calendar).not.toContain(label);
    expect(await (await yearRequest("/entries")).json()).toMatchObject([{ amountCent: 300 }]);
    const summary = { werbungskostenCent: 300 };
    expect(await (await yearRequest("")).json()).toMatchObject({ summary });
    expect(await (await request("/api/v1/years", { headers: { cookie } })).json()).toContainEqual(
      expect.objectContaining({ jahr: 2022, summary: expect.objectContaining(summary) }),
    );
    expect(await (await request("/api/v1/profile?jahr=2022", { headers: { cookie } })).json()).toMatchObject({
      profile: { staetten: [{ label }] },
    });
    const mcp = await mcpYear("list_entries");
    expect(mcp).toContain("[geschwärzt]");
    expect(mcp).not.toContain(label);
    expect(mcp).toContain('"amountCent":300');
    const transmission = database.query.submissions
      .findFirst({ where: (row, { eq }) => eq(row.mode, "sende") })
      .sync()!;
    expect(transmission.profileEnc).toBeTruthy();
    expect(Buffer.from(transmission.profileEnc!).toString()).not.toContain(profile.stnr13!);
    const legacy = { ...profile, bank: { ...profile.bank, iban_ausland: "AT611904300234573201" } };
    database.$client.run("update submissions set profile_enc = ? where id = ?", [
      sealSubmissionProfile(userId, transmission.ticket, legacy),
      transmission.id,
    ]);
    expect(await currentHash()).toBe(hash);
    database.$client.run("update submissions set profile_enc = null where id = ?", [transmission.id]);
    expect(await currentHash()).not.toBe(hash);
  } finally {
    database.$client.run("delete from kalender_ausnahmen where id = ?", [id]);
  }
});

test("keeps the submitted profile when an accepted transmission also reports errors", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const hash = await currentHash();
  mockSubmit({ code: 0, fehler: [{ art: "fehler", text: "Hinweis" }] });
  const sent = await submit({ mode: "sende", certificateId: insertCertificate(userId).id, pin, confirmed: true });
  expect(await sent.json()).toMatchObject({ status: "uebermittelt", valid: false });
  saveProfile(userId, { ...profile, staetten: [] });
  expect(await currentHash()).toBe(hash);
});

test("locks the year only after an accepted real transmission and never from a transfer ticket alone", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId);
  const input = { mode: "sende", certificateId: certificate.id, pin, confirmed: true };
  const logs = captureLogs();
  mockSubmit({ code: 610101210, transferticket: "etrejected01", returncodeTH: "601015001" });

  const rejected = await submit(input);
  expect(rejected.status).toBe(200);
  const rejectedText = await rejected.text();
  expect(JSON.parse(rejectedText)).toMatchObject({
    status: "entwurf",
    valid: false,
    submission: {
      mode: "sende",
      ericCode: 610101210,
      transferticket: "etrejected01",
      protokollDocumentId: null,
      valid: false,
      meldungen: [{ art: "fehler", fehlerId: "601015001", ref: null }],
    },
  });
  const output = logOutput(logs);
  expect(output).toContain("601015001");
  const stored = JSON.stringify(database.query.submissions.findMany().sync());
  for (const data of [rejectedText, output, stored]) {
    expect(data).not.toContain(profile.stnr13!);
    expect(data).not.toContain("Ordnungsbegriff");
  }
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(200);

  const write = storage.write;
  const viewsDuringArchive: unknown[] = [];
  spyOn(storage, "write").mockImplementation(async (key, bytes) => {
    viewsDuringArchive.push(await (await yearRequest("/validation")).json());
    return write(key, bytes);
  });
  mockSubmit({ code: 0, transferticket: "etaccepted01", pdf: true });
  const accepted = await submit(input);
  expect(viewsDuringArchive).toEqual([expect.objectContaining({ status: "uebermittelt" })]);
  expect(await accepted.json()).toMatchObject({
    status: "uebermittelt",
    valid: true,
    submission: { mode: "sende", transferticket: "etaccepted01", telenummer: "TN-4711" },
  });
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "uebermittelt",
    transmission: { mode: "sende", transferticket: "etaccepted01", protokollDocumentId: expect.any(String) },
  });
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(409);
  expect((await yearRequest("", "PUT", { beruf: "Neu" })).status).not.toBe(200);
  expect((await yearRequest("", "DELETE")).status).toBe(409);
  expect((await yearRequest("/validate", "POST")).status).toBe(409);
  expect((await yearRequest("/preview.pdf")).status).toBe(409);
  expect((await submit(input)).status).toBe(409);
});

test("keeps an accepted transmission when archiving its protocol fails", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  mockSubmit({ code: 0, transferticket: "etaccepted01", pdf: true });
  spyOn(storage, "write").mockRejectedValue(new Error("Disk full"));
  const sent = await submit({ mode: "sende", certificateId: insertCertificate(userId).id, pin, confirmed: true });
  expect(sent.status).toBe(200);
  expect(await sent.json()).toMatchObject({
    status: "uebermittelt",
    valid: true,
    submission: { transferticket: "etaccepted01", protokollDocumentId: null },
  });
});

test.each(["connection reset", "unexpected HTTP 422", "ERIC_TRANSFER_COM_ERROR"])(
  "prevents retrying a real transmission after %s",
  async (failure) => {
    process.env.ERIC_HERSTELLER_ID = "12345";
    await readyYear();
    const certificate = insertCertificate(userId);
    const requests = mockSubmit(async () => {
      if (failure === "unexpected HTTP 422") return new Response("<html>Unexpected response</html>", { status: 422 });
      if (failure === "ERIC_TRANSFER_COM_ERROR") return Response.json({ code: 610101200, fehler: [], hinweise: [] });
      throw new Error("Connection reset");
    });
    const input = { mode: "sende", certificateId: certificate.id, pin, confirmed: true };
    const hash = await currentHash();
    expect((await submit(input)).status).toBe(409);
    saveProfile(userId, { ...profile, staetten: [] });
    expect(await currentHash()).toBe(hash);
    expect(await (await yearRequest("/validation")).json()).toMatchObject({
      status: "entwurf",
      transmission: null,
      unconfirmedTransmission: { id: expect.any(String) },
    });
    expect((await submit(input)).status).toBe(409);
    expect((await yearRequest("", "DELETE")).status).toBe(409);
    expect(requests).toHaveLength(1);
  },
);

const storedSubmissions = () => database.query.submissions.findMany().sync();

async function unconfirmedId(): Promise<string> {
  const view = (await (await yearRequest("/validation")).json()) as { unconfirmedTransmission: { id: string } };
  return view.unconfirmedTransmission.id;
}

async function loseConnection() {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const input = { mode: "sende", certificateId: insertCertificate(userId).id, pin, confirmed: true };
  mockSubmit({ code: 610101200 });
  expect((await submit(input)).status).toBe(409);
  return input;
}

test("locks the year with the submitted profile once the user confirms the arrival", async () => {
  await loseConnection();
  const hash = await currentHash();
  const answer = { submissionId: await unconfirmedId(), received: true };
  const clicks = await Promise.all([1, 2].map(() => yearRequest("/outcome", "POST", answer)));
  expect(clicks.map(({ status }) => status).toSorted()).toEqual([204, 409]);
  expect(storedSubmissions()).toMatchObject([{ ericCode: USER_CONFIRMED_ERIC_CODE }]);
  saveProfile(userId, { ...profile, staetten: [] });
  expect(await (await yearRequest("/validation")).json()).toMatchObject({
    status: "uebermittelt",
    eingabenSha256: hash,
    unconfirmedTransmission: null,
    transmission: { valid: true, transferticket: null, telenummer: null, protokollDocumentId: null },
  });
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(409);
  expect((await yearRequest("/outcome", "POST", { ...answer, received: false })).status).toBe(409);
  expect(await (await yearRequest("")).json()).toMatchObject({ status: "uebermittelt" });
});

test("releases the year only for the attempt that did not arrive", async () => {
  const input = await loseConnection();
  const attempt = storedSubmissions()[0]!;
  const first = { submissionId: await unconfirmedId(), received: false };
  expect((await yearRequest("/outcome", "POST", first)).status).toBe(204);
  expect(storedSubmissions()).toEqual([{ ...attempt, ericCode: USER_NOT_RECEIVED_ERIC_CODE }]);
  expect((await yearRequest("", "DELETE")).status).toBe(409);
  expect((await yearRequest("/entries", "POST", equipment)).status).toBe(200);

  expect((await submit(input)).status).toBe(409);
  const second = await unconfirmedId();
  expect(second).not.toBe(first.submissionId);
  const stale = await Promise.all(
    [true, false].map((received) => yearRequest("/outcome", "POST", { ...first, received })),
  );
  expect(stale.map(({ status }) => status)).toEqual([409, 409]);
  expect(await unconfirmedId()).toBe(second);
  expect((await yearRequest("/outcome", "POST", { submissionId: second, received: false })).status).toBe(204);
  const view = await getValidation(userId, 2022);
  expect(view).toMatchObject({ status: "entwurf", unconfirmedTransmission: null, transmission: null });
  expect(view.releasedTransmissions).toHaveLength(2);
  for (const { ticket, createdAt } of storedSubmissions()) {
    expect(view.releasedTransmissions).toContainEqual({ ticket, createdAt: createdAt.toISOString() });
  }
});

test("uses the edited profile after release and freezes the next transmission's copy", async () => {
  const input = await loseConnection();
  const original = await currentHash();
  saveProfile(userId, { ...profile, bank: { keine: true }, person: { ...profile.person, name: "Zweitname" } });
  expect(await currentHash()).toBe(original);
  const answer = { submissionId: await unconfirmedId(), received: false };
  expect((await yearRequest("/outcome", "POST", answer)).status).toBe(204);
  const edited = await currentHash();
  expect(edited).not.toBe(original);
  setEricFetcher(async () => Response.json({ code: 0, fehler: [], hinweise: [] }));
  expect(await (await yearRequest("/validate", "POST")).json()).toMatchObject({ status: "geprueft" });
  mockSubmit({ code: 0 });
  expect(await (await submit(input)).json()).toMatchObject({ status: "uebermittelt" });
  saveProfile(userId, { ...profile, staetten: [] });
  expect(await currentHash()).toBe(edited);
  expect((await getValidation(userId, 2022)).releasedTransmissions).toHaveLength(1);
  expect(await (await request("/api/v1/profile?jahr=2022", { headers: { cookie } })).json()).toMatchObject({
    profile: { person: { name: "Zweitname" } },
  });
});

test("masks a name known only from a released attempt in MCP and keeps its ticket private", async () => {
  await loseConnection();
  const { id, ticket } = storedSubmissions()[0]!;
  expect((await yearRequest("/outcome", "POST", { submissionId: id, received: false })).status).toBe(204);
  saveProfile(userId, { ...profile, person: { ...profile.person, name: "Zweitname" } });
  expect((await yearRequest("/entries", "POST", { ...equipment, titel: profile.person.name })).status).toBe(200);
  const mcp = await mcpYear("list_entries");
  expect(mcp).toContain("[geschwärzt]");
  expect(mcp).not.toContain(profile.person.name);
  const status = await mcpYear("get_year_status");
  expect(status).toContain("hasProfile");
  expect(status).not.toContain(ticket);
  expect(status).not.toContain("releasedTransmissions");
});

test("rejects an outcome while sending, from another account and from MCP", async () => {
  await loseConnection();
  const answer = { submissionId: await unconfirmedId(), received: false };
  const before = storedSubmissions();
  const { id: yearId } = ensureTaxYear(userId, 2022);
  submittingTaxYears.add(yearId);
  try {
    expect((await yearRequest("/outcome", "POST", answer)).status).toBe(409);
  } finally {
    submittingTaxYears.delete(yearId);
  }
  const other = await createSession("alice@tax-tracker.local", "Other");
  ensureTaxYear(other.user.id, 2022);
  expect((await yearRequest("/outcome", "POST", answer, { cookie: other.cookie })).status).toBe(409);
  const authorization = `Bearer ${await mcpAccessToken(cookie, clientId, redirectUri)}`;
  expect((await yearRequest("/outcome", "POST", answer, { cookie: "", authorization })).status).toBe(401);
  expect(storedSubmissions()).toEqual(before);
});

test.each([
  ["sende", 0],
  ["sende", 610101210],
  ["sende_test", UNCONFIRMED_ERIC_CODE],
] as const)("rejects an outcome for a %s submission with ERiC code %d", async (mode, ericCode) => {
  await loseConnection();
  const submissionId = await unconfirmedId();
  database.$client.run("update submissions set mode = ?, eric_code = ? where id = ?", [mode, ericCode, submissionId]);
  const answers = await Promise.all(
    [true, false].map((received) => yearRequest("/outcome", "POST", { submissionId, received })),
  );
  expect(answers.map(({ status }) => status)).toEqual([409, 409]);
  expect(storedSubmissions()).toMatchObject([{ mode, ericCode }]);
});

test("discards a preview that finishes after the year was transmitted", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId);
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const { promise: started, resolve: start } = Promise.withResolvers<void>();
  setEricFetcher(async (incoming) => {
    if (new URL(incoming.url).pathname === "/submit") return Response.json({ code: 0, fehler: [], hinweise: [] });
    start();
    await released;
    return Response.json({ code: 0, fehler: [], hinweise: [], pdfBase64: Buffer.from(protocolPdf).toString("base64") });
  });
  const preview = yearRequest("/preview.pdf");
  await Promise.race([started, preview]);
  const sent = await submit({ mode: "sende", certificateId: certificate.id, pin, confirmed: true });
  release();
  expect(sent.status).toBe(200);
  expect((await preview).status).toBe(409);
});

test("discards a validation that finishes after the year was transmitted", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId);
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const { promise: started, resolve: start } = Promise.withResolvers<void>();
  setEricFetcher(async (incoming) => {
    if (new URL(incoming.url).pathname === "/validate") {
      start();
      await released;
    }
    return Response.json({ code: 0, fehler: [], hinweise: [] });
  });
  const validation = yearRequest("/validate", "POST");
  await Promise.race([started, validation]);
  const sent = await submit({ mode: "sende", certificateId: certificate.id, pin, confirmed: true }).finally(release);
  expect(sent.status).toBe(200);
  expect((await validation).status).toBe(409);
  expect(
    database.query.submissions
      .findMany()
      .sync()
      .map(({ mode }) => mode),
  ).toEqual(["sende"]);
});

test("rejects duplicate sends and year mutations while a transmission is in progress", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId, { test: true });
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const { promise: started, resolve: start } = Promise.withResolvers<void>();
  const requests = mockSubmit(async () => {
    start();
    await released;
    return Response.json({ code: 0, fehler: [], hinweise: [] });
  });
  const input = { mode: "sende_test", certificateId: certificate.id, pin, confirmed: true };
  const first = submit(input);
  await Promise.race([started, first]);
  const responses = await Promise.all([
    submit(input),
    yearRequest("/entries", "POST", equipment),
    yearRequest("", "DELETE"),
  ]);
  release();
  const accepted = await first;
  expect(responses.map(({ status }) => status)).toEqual([409, 409, 409]);
  expect(accepted.status).toBe(200);
  expect(requests).toHaveLength(1);
});

async function mcpYear(name: string) {
  const token = await mcpAccessToken(cookie, clientId, redirectUri, [mcpStatusScope, mcpTaxReadScope]);
  const mcp = await request("/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: { jahr: 2022 } },
    }),
  });
  expect(mcp.status).toBe(200);
  return mcp.text();
}

test("never persists, logs or returns the PIN, including through MCP", async () => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  await readyYear();
  const certificate = insertCertificate(userId, { test: true });
  const logs = captureLogs();
  mockSubmit({ code: 0, transferticket: "etsecret0001", pdf: true });
  const response = await submit({ mode: "sende_test", certificateId: certificate.id, pin, confirmed: true });
  const responses = [await response.text(), await (await yearRequest("/validation")).text()];

  const mcpText = await mcpYear("get_year_status");
  expect(mcpText).toContain("Testübermittlung erfolgreich. Noch nicht abgegeben.");
  const { ticket, protokollDocumentId } = storedSubmissions()[0]!;
  for (const secret of ["etsecret0001", "TN-4711", pin, certificate.id, ticket, protokollDocumentId!]) {
    expect(mcpText).not.toContain(secret);
  }

  const dump = Buffer.from(database.$client.serialize()).toString("latin1");
  const output = logOutput(logs);
  const stored = [...objects.values()].map((bytes) => Buffer.from(bytes).toString("latin1"));
  for (const data of [...responses, mcpText, dump, output, ...stored]) expect(data).not.toContain(pin);
});

test("resolves ERIC_HERSTELLER_ID from runtime env with baked-in fallback", () => {
  expect(resolveHerstellerId({}, "12345")).toBe("12345");
  expect(resolveHerstellerId({ ERIC_HERSTELLER_ID: "" }, "12345")).toBe("12345");
  expect(resolveHerstellerId({ ERIC_HERSTELLER_ID: "54321" }, "12345")).toBe("54321");
  expect(resolveHerstellerId({ ERIC_HERSTELLER_ID: "99999" }, "12345")).toBeUndefined();
  expect(resolveHerstellerId({}, "99999")).toBeUndefined();
  expect(resolveHerstellerId({}, "74931")).toBeUndefined();
  expect(resolveHerstellerId({}, undefined)).toBeUndefined();
});
