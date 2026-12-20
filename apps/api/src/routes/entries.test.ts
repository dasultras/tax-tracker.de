import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import type { YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { documents, kalenderAusnahmen, submissions } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { app } from "../app";
import { auth } from "../auth";
import { database } from "../db";
import { createEntry, listEntries, updateEntry } from "../services/entries";
import { saveProfile } from "../services/profile";
import { submittingTaxYears, UNCONFIRMED_ERIC_CODE } from "../services/tax-years";

const { API_URL, DATABASE_PATH } = parseEnv(process.env);
const prefix = "/api/v1/years";
const accounts = [
  { email: "alice@tax-tracker.local", name: "Alice" },
  { email: "mcp@tax-tracker.local", name: "Bob" },
] as const;
const sessions = new Map<string, { userId: string; sessionId: string; cookie: string; created: boolean }>();

const angaben: YearAngaben = {
  beruf: "Entwickler",
  antraege: {},
  elstam_freibetrag: false,
  ergaenzend: "keine",
  belege_nachgereicht: false,
  kap: { guenstiger: false, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};

const meta = { titel: "Testeintrag", herkunft: "nutzer", via: "web" } as const;
const offen = { ...meta, kind: "offen", payload: {} } as const satisfies Entry;
const wege = {
  ...meta,
  kind: "n.wege",
  payload: {
    staette_id: "hauptstaette",
    km: 25,
    km_pkw: 20,
    km_sammel: 0,
    km_oepnv: 5,
  },
} as const satisfies Entry;
const arbeitsmittel = {
  ...meta,
  kind: "n.arbeitsmittel",
  datum: "2025-04-01",
  payload: { betrag_cent: 24_950, ust_pct: 19, ist_computer: true, beruflicher_anteil_pct: 100 },
} as const satisfies Entry;
const lstb = {
  ...meta,
  kind: "lstb",
  payload: {
    arbeitgeber_label: "Example GmbH",
    steuerklasse: 1,
    brutto_cent: 4_860_000,
    lohnsteuer_cent: 721_400,
    soli_cent: 0,
    kist_cent: 0,
    rv_an_cent: 200_000,
    rv_ag_cent: 200_000,
    kv_an_cent: 100_000,
    pv_an_cent: 40_000,
    av_an_cent: 50_000,
  },
} as const satisfies Entry;

beforeAll(async () => {
  if (DATABASE_PATH !== ":memory:") throw new Error("Entries tests require an in-memory database");
  migrateDatabase(database);
  const { internalAdapter, authCookies, secret } = await auth.$context;
  await Promise.all(
    accounts.map(async (account) => {
      const existing = (await internalAdapter.findUserByEmail(account.email))?.user;
      const user =
        existing ?? (await internalAdapter.createUser({ ...account, emailVerified: true }, { method: "oauth" }));
      if (!user) throw new Error("Test user is missing");
      const session = await internalAdapter.createSession(user.id);
      if (!session) throw new Error("Test session is missing");
      const signature = await makeSignature(session.token, secret);
      sessions.set(account.name, {
        userId: user.id,
        sessionId: session.id,
        cookie: `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${signature}`)}`,
        created: !existing,
      });
    }),
  );
});

afterAll(() => {
  for (const { userId, sessionId, created } of sessions.values()) {
    database.$client.run("delete from submissions where tax_year_id in (select id from tax_years where user_id = ?)", [
      userId,
    ]);
    database.$client.run("delete from tax_years where user_id = ?", [userId]);
    database.$client.run("delete from kalender_ausnahmen where user_id = ?", [userId]);
    database.$client.run("delete from profiles where user_id = ?", [userId]);
    database.$client.run("delete from documents where user_id = ? and via = 'entries-test'", [userId]);
    database.$client.run("delete from session where id = ?", [sessionId]);
    if (created) database.$client.run("delete from user where id = ?", [userId]);
  }
});

function request(
  path = "",
  method = "GET",
  body?: unknown,
  account: "Alice" | "Bob" | null = "Alice",
  expectedUpdatedAt?: string,
) {
  const headers = new Headers();
  if (account) {
    const session = sessions.get(account);
    if (!session) throw new Error("Test session is missing");
    headers.set("cookie", session.cookie);
  }
  if (body !== undefined) headers.set("content-type", "application/json");
  if (expectedUpdatedAt) headers.set("x-expected-updated-at", expectedUpdatedAt);
  return app.handle(
    new Request(new URL(`${prefix}${path}`, API_URL).href, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

async function responseString(response: Pick<Response, "json">, key = "id"): Promise<string> {
  const body: unknown = await response.json();
  const value = body && typeof body === "object" ? Reflect.get(body, key) : undefined;
  if (typeof value !== "string") throw new Error(`Missing response field ${key}`);
  return value;
}

describe("tax years and entries", () => {
  test("requires a web session", async () => {
    expect((await request("", "GET", undefined, null)).status).toBe(401);
    expect((await request("/2025/entries", "POST", offen, null)).status).toBe(401);
  });

  test("creates, lists, edits and deletes supported tax years", async () => {
    expect((await request("/2026", "PUT", angaben)).status).toBe(422);
    expect((await request("/2026/entries", "POST", offen)).status).toBe(422);
    expect((await request("/2022")).status).toBe(404);
    expect((await request("/2022", "PUT", { ...angaben, beruf: "" })).status).toBe(422);
    expect((await request("/2022", "PUT", angaben)).status).toBe(200);
    expect((await request("/2023", "PUT", angaben)).status).toBe(200);
    const updated = await request("/2022", "PUT", { ...angaben, beruf: "Berater" });
    expect(updated.status).toBe(200);
    expect(await (await request("/2022")).json()).toMatchObject({
      jahr: 2022,
      angaben: { beruf: "Berater" },
      status: "entwurf",
      entries: [],
      summary: { entryCount: 0 },
    });
    expect(await (await request()).json()).toMatchObject([{ jahr: 2023 }, { jahr: 2022 }]);
    expect((await request("/2022", "DELETE")).status).toBe(204);
    expect((await request("/2023", "DELETE")).status).toBe(204);
    expect((await request("/2022")).status).toBe(404);
  });

  test("captures all M2 kinds, filters by kind and calculates previews", async () => {
    const userId = sessions.get("Alice")!.userId;
    saveProfile(userId, {
      person: {},
      adressen: [{ id: "home" }],
      bank: { keine: true },
      religion: [],
      staetten: [
        { id: "hauptstaette", label: "Büro", strasse: "Bürostraße 1", plz: "10115", ort: "Berlin", von: "2025-01-01" },
      ],
    });
    database
      .insert(kalenderAusnahmen)
      .values([
        { userId, ausnahme: { art: "fahrt", staette_id: "hauptstaette", ab: "2025-01-01", bis: "2025-03-21" } },
        { userId, ausnahme: { art: "homeoffice", ab: "2025-04-01", bis: "2025-04-02" } },
      ])
      .run();
    const examples = [
      lstb,
      wege,
      arbeitsmittel,
      offen,
      { ...meta, kind: "n.homeoffice", payload: {} },
      { ...meta, kind: "n.berufsverband", payload: { betrag_cent: 1000, gewerkschaft: false } },
      { ...meta, kind: "n.fortbildung", payload: { betrag_cent: 2000, zuschuss_cent: 1000 } },
      { ...meta, kind: "n.reise", payload: { tage: 1, km_gefahren: 100, fahrzeug: "pkw" } },
      { ...meta, kind: "n.verpflegung", payload: { tage_8h: 1, tage_anab: 0, tage_24h: 0 } },
      { ...meta, kind: "n.sonstige", payload: { betrag_cent: 1600, art: "kontofuehrung" } },
    ] satisfies Entry[];
    const path = "/2025/entries";
    const created = await Promise.all(
      examples.map(async (entry) => {
        const response = await request(path, "POST", entry);
        expect(response.status).toBe(200);
        return { id: await responseString(response.clone()), updatedAt: await responseString(response, "updatedAt") };
      }),
    );
    const ids = created.map(({ id }) => id);
    expect((await request(path, "POST", { ...wege, payload: { ...wege.payload, km: 24 } })).status).toBe(422);
    expect((await request(path, "POST", { ...arbeitsmittel, datum: undefined })).status).toBe(422);
    expect(await (await request(`${path}?kind=n.wege`)).json()).toMatchObject([
      { id: ids[1], payload: { wohnort_id: "home" }, amountCent: 63_200 },
    ]);
    expect(await (await request("/2025")).json()).toMatchObject({
      summary: {
        entryCount: 10,
        lstbCount: 1,
        bruttoCent: 4_860_000,
        werbungskostenCount: 8,
        werbungskostenCent: 97_350,
        offenCount: 1,
      },
    });

    const update = await request(
      `${path}/${ids[7]}`,
      "PUT",
      {
        ...meta,
        kind: "n.reise",
        payload: { tage: 1, fahrtkosten_cent: 1400 },
      },
      "Alice",
      created[7]!.updatedAt,
    );
    expect(update.status).toBe(200);
    expect(await update.json()).toMatchObject({ id: ids[7], payload: { tage: 1, fahrtkosten_cent: 1400 } });
    expect((await request(`${path}/${ids[3]}`, "DELETE")).status).toBe(204);
    expect(await (await request(`${path}?kind=offen`)).json()).toEqual([]);
    expect((await request("/2025", "DELETE")).status).toBe(204);
    expect((await request(path)).status).toBe(404);
  });

  test("rejects a stale web edit after a service update", async () => {
    const path = "/2024/entries";
    const original = await request(path, "POST", offen);
    const id = await responseString(original.clone());
    const updatedAt = await responseString(original, "updatedAt");
    try {
      updateEntry(
        sessions.get("Alice")!.userId,
        2024,
        id,
        { ...offen, titel: "Aus MCP" },
        { expectedUpdatedAt: updatedAt },
      );
      expect((await request(`${path}/${id}`, "PUT", offen, "Alice", updatedAt)).status).toBe(409);
      expect((await request(`${path}/${id}`, "PUT", offen)).status).toBe(422);
      expect(await (await request(path)).json()).toMatchObject([{ id, titel: "Aus MCP" }]);
    } finally {
      expect((await request("/2024", "DELETE")).status).toBe(204);
    }
  });

  test.each(["sent", "pending", "unconfirmed"] as const)("protects cross-year depreciation while %s", async (state) => {
    const purchase = {
      ...arbeitsmittel,
      datum: "2023-12-01",
      payload: { ...arbeitsmittel.payload, betrag_cent: 120_000, ist_computer: false, nutzungsdauer_jahre: 2 },
    };
    const path = "/2023/entries";
    const createEquipment = await request(path, "POST", purchase);
    const id = await responseString(createEquipment.clone());
    const updatedAt = await responseString(createEquipment, "updatedAt");
    const createOpen = await request(path, "POST", offen);
    const openId = await responseString(createOpen.clone());
    const openUpdatedAt = await responseString(createOpen, "updatedAt");
    const taxYearId = await responseString(await request("/2024", "PUT", angaben));
    const lock =
      state === "pending"
        ? undefined
        : database
            .insert(submissions)
            .values({
              taxYearId,
              mode: "sende",
              datenart: "ESt_2024",
              ticket: crypto.randomUUID(),
              eingabenSha256: "test-hash",
              ericCode: state === "sent" ? 0 : UNCONFIRMED_ERIC_CODE,
              meldungen: [],
            })
            .returning()
            .get();
    if (state === "pending") submittingTaxYears.add(taxYearId);
    try {
      const responses = await Promise.all([
        request(path, "POST", purchase),
        request(`${path}/${id}`, "PUT", offen, "Alice", updatedAt),
        request(`${path}/${id}`, "PUT", { ...purchase, datum: "2025-01-01" }, "Alice", updatedAt),
        request(`${path}/${openId}`, "PUT", purchase, "Alice", openUpdatedAt),
        request(`${path}/${id}`, "DELETE"),
        request("/2023", "DELETE"),
      ]);
      expect(responses.map(({ status }) => status)).toEqual([409, 409, 409, 409, 409, 409]);
      const document = database
        .insert(documents)
        .values({
          userId: sessions.get("Alice")!.userId,
          storageKey: crypto.randomUUID(),
          sha256: crypto.randomUUID(),
          mime: "application/pdf",
          size: 100,
          filename: "purchase.pdf",
          klasse: "C",
          via: "entries-test",
        })
        .returning()
        .get();
      expect(
        (await request(`${path}/${id}`, "PUT", { ...purchase, documentId: document.id }, "Alice", updatedAt)).status,
      ).toBe(200);
      expect((await request(path, "POST", { ...purchase, datum: "2022-01-01" })).status).toBe(200);
      expect((await request(path, "POST", arbeitsmittel)).status).toBe(200);
      expect((await request(path, "POST", { ...arbeitsmittel, datum: "2023-12-01" })).status).toBe(200);
    } finally {
      submittingTaxYears.delete(taxYearId);
      if (lock) database.$client.run("delete from submissions where id = ?", [lock.id]);
      expect((await request("/2024", "DELETE")).status).toBe(204);
      const deleted = await request("/2023", "DELETE");
      expect([204, 404]).toContain(deleted.status);
    }
  });

  test("replays canonical content and rejects a different payload for the same key", async () => {
    const path = "/2024/entries";
    const entry = { ...wege, idempotencyKey: "commute-2024" };
    const original = await request(path, "POST", entry);
    const replay = await request(path, "POST", {
      ...entry,
      titel: ` ${entry.titel} `,
      payload: Object.fromEntries(Object.entries(entry.payload).toReversed()),
    });
    expect(original.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(await original.json());
    expect(
      (await request(path, "POST", { ...entry, payload: { ...entry.payload, oepnv_kosten_cent: 100 } })).status,
    ).toBe(409);
    expect(await (await request(path)).json()).toHaveLength(1);
    expect((await request("/2024", "DELETE")).status).toBe(204);
  });

  test("scopes every year, entry and linked document to its owner", async () => {
    const path = "/2025/entries";
    const aliceResponse = await request(path, "POST", offen);
    expect(aliceResponse.status).toBe(200);
    const aliceEntryId = await responseString(aliceResponse.clone());
    const aliceUpdatedAt = await responseString(aliceResponse, "updatedAt");
    expect(await (await request("", "GET", undefined, "Bob")).json()).toEqual([]);
    expect((await request("/2025", "GET", undefined, "Bob")).status).toBe(404);
    expect((await request(path, "GET", undefined, "Bob")).status).toBe(404);
    expect((await request("/2025", "DELETE", undefined, "Bob")).status).toBe(404);
    expect((await request("/2025", "PUT", { ...angaben, beruf: "Bob" }, "Bob")).status).toBe(200);
    expect(await (await request(path, "GET", undefined, "Bob")).json()).toEqual([]);
    expect((await request(`${path}/${aliceEntryId}`, "PUT", offen, "Bob", aliceUpdatedAt)).status).toBe(404);
    expect((await request(`${path}/${aliceEntryId}`, "DELETE", undefined, "Bob")).status).toBe(404);

    const bob = sessions.get("Bob");
    if (!bob) throw new Error("Bob is missing");
    const doc = database
      .insert(documents)
      .values({
        userId: bob.userId,
        storageKey: crypto.randomUUID(),
        sha256: crypto.randomUUID(),
        mime: "application/pdf",
        size: 100,
        filename: "test.pdf",
        klasse: "B",
        via: "entries-test",
      })
      .returning()
      .get();
    expect((await request(path, "POST", { ...offen, documentId: "missing" })).status).toBe(404);
    expect((await request(path, "POST", { ...offen, documentId: doc.id })).status).toBe(403);
    expect(
      (await request(`${path}/${aliceEntryId}`, "PUT", { ...offen, documentId: doc.id }, "Alice", aliceUpdatedAt))
        .status,
    ).toBe(403);
    expect((await request(path, "POST", { ...offen, documentId: doc.id }, "Bob")).status).toBe(200);
    expect((await request("/2025", "DELETE", undefined, "Bob")).status).toBe(204);
    expect(await (await request(path)).json()).toMatchObject([{ id: aliceEntryId }]);
    expect((await request("/2025", "DELETE")).status).toBe(204);
  });

  test.each([
    { jahr: 2022, mode: "sende", ericCode: 0, transferticket: null, locked: true },
    { jahr: 2023, mode: "sende", ericCode: 610001003, transferticket: null, locked: true },
    { jahr: 2024, mode: "sende_test", ericCode: 0, transferticket: "test-ticket", locked: false },
    { jahr: 2025, mode: "sende", ericCode: 610101210, transferticket: "failed-ticket", locked: false },
    { jahr: 2025, mode: "validiere", ericCode: 0, transferticket: null, locked: false },
  ] as const)("derives the lock from $mode and $ericCode", async ({ jahr, mode, ericCode, transferticket, locked }) => {
    const path = `/${jahr}`;
    const year = await request(path, "PUT", angaben);
    expect(year.status).toBe(200);
    const taxYearId = await responseString(year);
    const entry = await request(`${path}/entries`, "POST", offen);
    expect(entry.status).toBe(200);
    const id = await responseString(entry.clone());
    const updatedAt = await responseString(entry, "updatedAt");
    const submission = database
      .insert(submissions)
      .values({
        taxYearId,
        mode,
        datenart: `ESt_${jahr}`,
        ticket: crypto.randomUUID(),
        eingabenSha256: "test-hash",
        ericCode,
        transferticket,
        meldungen: [],
      })
      .returning()
      .get();
    try {
      expect(await (await request(path)).json()).toMatchObject({ status: locked ? "uebermittelt" : "entwurf" });
      expect((await request(`${path}/entries`)).status).toBe(200);
      expect((await request(path, "PUT", angaben)).status).toBe(locked ? 409 : 200);
      expect((await request(`${path}/entries`, "POST", offen)).status).toBe(locked ? 409 : 200);
      expect((await request(`${path}/entries/${id}`, "PUT", offen, "Alice", updatedAt)).status).toBe(
        locked ? 409 : 200,
      );
      expect((await request(`${path}/entries/${id}`, "DELETE")).status).toBe(locked ? 409 : 204);
      const deleteProtected = mode === "sende";
      expect((await request(path, "DELETE")).status).toBe(deleteProtected ? 409 : 204);
    } finally {
      database.$client.run("delete from submissions where id = ?", [submission.id]);
      if (mode === "sende") expect((await request(path, "DELETE")).status).toBe(204);
    }
  });
});

test("keeps an omitted residence bound across retries, edits and a move without rewriting old rows", () => {
  const userId = sessions.get("Alice")!.userId;
  database.$client.run("delete from profiles where user_id = ?", [userId]);
  const base = {
    person: {},
    bank: { keine: true },
    religion: [],
    staetten: [
      {
        id: wege.payload.staette_id,
        label: "Büro",
        strasse: "Bürostraße 1",
        plz: "10115",
        ort: "Berlin",
        von: "2022-01-01",
      },
    ],
  };
  database
    .insert(kalenderAusnahmen)
    .values({
      userId,
      ausnahme: { art: "fahrt", staette_id: wege.payload.staette_id, ab: "2022-03-30", bis: "2022-04-02" },
    })
    .run();
  saveProfile(userId, { ...base, adressen: [{ id: "home" }] });
  const input = { ...wege, idempotencyKey: "commute-2022" };
  const { id } = createEntry(userId, 2022, input);
  database.$client.run("update entries set payload=? where id=?", [JSON.stringify(wege.payload), id]);
  saveProfile(userId, { ...base, adressen: [{ id: "home", bis: "2022-03-31" }, { id: "new" }] });
  const expected = { id, payload: { wohnort_id: "home", km: 25 } };
  expect(createEntry(userId, 2022, input)).toMatchObject(expected);
  expect(listEntries(userId, 2022)).toContainEqual(
    expect.objectContaining({ id, amountCent: 1580, payload: expect.objectContaining(expected.payload) }),
  );
  expect(database.query.entries.findFirst({ where: (row, { eq }) => eq(row.id, id) }).sync()?.payload).toEqual(
    wege.payload,
  );
  expect(updateEntry(userId, 2022, id, wege)).toMatchObject(expected);
  const next = createEntry(userId, 2022, { ...wege, payload: { ...wege.payload, km: 20, km_oepnv: 0 } });
  expect(next.payload).toMatchObject({ wohnort_id: "new" });
  expect(listEntries(userId, 2022).find((row) => row.id === next.id)?.amountCent).toBe(1200);
});
