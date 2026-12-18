import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import {
  DOCUMENT_MAX_BYTES,
  DocumentListSchema,
  DocumentUploadResponseSchema,
} from "@tax-tracker/shared/contracts/document";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { oauthClient, oauthClientResource, oauthResource, submissions } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { Elysia } from "elysia";
import { app } from "../app";
import { auth, mcpResource, oauthIssuer } from "../auth";
import { database } from "../db";
import type { DocumentStorage } from "../services/documents";
import { createDocumentRoutes } from "./documents";
import { entryRoutes } from "./entries";

const { API_URL, DATABASE_PATH } = parseEnv(process.env);
const prefix = "/api/v1/documents";
const objects = new Map<string, Uint8Array>();
let writes = 0;
let failDelete = false;
let waitForConcurrentWrite: (() => Promise<void>) | undefined;

const storage: DocumentStorage = {
  async write(path, bytes) {
    writes++;
    await waitForConcurrentWrite?.();
    objects.set(path, bytes);
    return bytes.length;
  },
  file(path) {
    return {
      async bytes() {
        const bytes = objects.get(path);
        if (!bytes) throw new Error("Missing test object");
        return bytes;
      },
    };
  },
  async delete(path) {
    if (failDelete) throw new Error("Test storage unavailable");
    objects.delete(path);
  },
};
const testApp = new Elysia().use(createDocumentRoutes(storage)).use(entryRoutes);
const sessions = new Map<string, { userId: string; sessionId: string; cookie: string; created: boolean }>();
const pdf = "%PDF-1.7\nTest receipt\n%%EOF";
const clientId = "documents-test-client";
const redirectUri = "https://example.com/callback";

beforeAll(async () => {
  if (DATABASE_PATH !== ":memory:") throw new Error("Documents tests require an in-memory database");
  migrateDatabase(database);
  const { internalAdapter, authCookies, secret } = await auth.$context;
  const accounts = [
    ["Alice", "alice@tax-tracker.local"],
    ["Bob", "mcp@tax-tracker.local"],
  ] as const;
  await Promise.all(
    accounts.map(async ([name, email]) => {
      const existing = (await internalAdapter.findUserByEmail(email))?.user;
      const user =
        existing ?? (await internalAdapter.createUser({ name, email, emailVerified: true }, { method: "oauth" }));
      const session = user && (await internalAdapter.createSession(user.id));
      if (!user || !session) throw new Error("Missing test session");
      const signature = await makeSignature(session.token, secret);
      sessions.set(name, {
        userId: user.id,
        sessionId: session.id,
        cookie: `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${signature}`)}`,
        created: !existing,
      });
    }),
  );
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
    })
    .run();
  database.insert(oauthClientResource).values({ id: clientId, clientId, resourceId: mcpResource }).run();
});

afterAll(() => {
  database.$client.run("delete from oauth_client where client_id = ?", [clientId]);
  for (const { userId, sessionId, created } of sessions.values()) {
    database.$client.run("delete from session where id = ?", [sessionId]);
    if (created) database.$client.run("delete from user where id = ?", [userId]);
  }
});

function request(path: string, init: RequestInit = {}, account: "Alice" | "Bob" | null = "Alice") {
  const headers = new Headers(init.headers);
  const cookie = account && sessions.get(account)?.cookie;
  if (cookie) headers.set("cookie", cookie);
  return testApp.handle(new Request(new URL(path, API_URL).href, { ...init, headers }));
}

function responseString(body: unknown, key: string): string {
  const value = body && typeof body === "object" ? Reflect.get(body, key) : undefined;
  if (typeof value !== "string") throw new Error(`Missing response field ${key}`);
  return value;
}

function upload(file: File, klasse?: string) {
  const body = new FormData();
  body.set("file", file);
  if (klasse) body.set("klasse", klasse);
  return request(prefix, { method: "POST", body });
}

function entryRequest(path: string, method: "POST" | "PUT", documentId?: string, expectedUpdatedAt?: string) {
  return request(path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(expectedUpdatedAt && { "x-expected-updated-at": expectedUpdatedAt }),
    },
    body: JSON.stringify({
      kind: "offen",
      titel: "Testbeleg",
      datum: "2024-01-02",
      via: "web",
      herkunft: "beleg",
      payload: {},
      documentId,
    }),
  });
}

function oauth(path: string, init: RequestInit) {
  return app.handle(new Request(new URL(path, API_URL).href, init));
}

async function mcpAccessToken(cookie: string): Promise<string> {
  const verifier = "documents-pkce-verifier-01234567890-abcdefgh";
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: mcpStatusScope,
    resource: mcpResource,
    code_challenge_method: "S256",
    code_challenge: new Bun.CryptoHasher("sha256").update(verifier).digest("base64url"),
  });
  const authorize = await oauth(`/api/auth/oauth2/authorize?${query}`, { headers: { cookie, accept: "text/html" } });
  const consentUrl = new URL(authorize.headers.get("location") ?? "", oauthIssuer);
  expect(consentUrl.pathname).toBe("/consent");
  const consent = await oauth("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { cookie, origin: oauthIssuer, "content-type": "application/json" },
    body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
  });
  expect(consent.status).toBe(200);
  const code = new URL(responseString(await consent.json(), "url")).searchParams.get("code");
  if (!code) throw new Error("Missing OAuth code");
  const exchange = await oauth("/api/auth/oauth2/token", {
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
  expect(exchange.status).toBe(200);
  return responseString(await exchange.json(), "access_token");
}

test("encrypts receipts, returns linked entries on duplicates and protects content and deletion", async () => {
  const file = new File([pdf], "Lohnnachweis März.pdf", { type: "application/pdf" });
  const created = await upload(file, "B");
  expect(created.status).toBe(201);
  const initial = DocumentUploadResponseSchema.parse(await created.json());
  const { id, filename } = initial.document;
  expect(initial).toMatchObject({
    duplicate: false,
    document: { klasse: "B", filename: file.name },
    linkedEntries: [],
  });
  expect(objects.size).toBe(1);
  expect(writes).toBe(1);
  const path = `${prefix}/${id}`;
  const ciphertext = [...objects.values()][0];
  expect(ciphertext && Buffer.from(ciphertext).includes("%PDF-")).toBe(false);
  expect([...objects.keys()][0]).toEndWith(`/${id}.enc`);

  const content = await request(`${path}/content`);
  expect(content.status).toBe(200);
  expect(content.headers.get("content-type")).toBe(file.type);
  expect(content.headers.get("content-disposition")).toBe(
    `attachment; filename="Lohnnachweis M_rz.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  );
  expect(content.headers.get("cache-control")).toBe("no-store");
  expect(content.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await content.bytes()).toEqual(new TextEncoder().encode(pdf));
  const inline = await request(`${path}/content?inline=1`);
  expect(inline.headers.get("content-disposition")).toStartWith("inline; ");
  expect(inline.headers.get("x-content-type-options")).toBe("nosniff");
  expect((await request(`${path}/content?inline=yes`)).status).toBe(422);
  expect((await request(`${path}/content`, {}, "Bob")).status).toBe(403);
  expect((await request(path, { method: "DELETE" }, "Bob")).status).toBe(403);

  const alice = sessions.get("Alice");
  if (!alice) throw new Error("Missing test account");
  const token = await mcpAccessToken(alice.cookie);
  const bearer = { authorization: `Bearer ${token}` };
  const mcp = await app.handle(
    new Request(new URL("/mcp", API_URL).href, {
      method: "POST",
      headers: { ...bearer, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: LATEST_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "documents-test", version: "1" },
        },
      }),
    }),
  );
  expect(mcp.status).toBe(200);
  expect((await request(`${path}/content`, { headers: bearer }, null)).status).toBe(401);

  const yearPath = "/api/v1/years/2024/entries";
  const linked = await entryRequest(yearPath, "POST", id);
  expect(linked.status).toBe(200);
  const linkedBody = await linked.json();
  const entry = { id: responseString(linkedBody, "id"), taxYearId: responseString(linkedBody, "taxYearId") };
  const repeated = await upload(file, "C");
  expect(repeated.status).toBe(200);
  const duplicate = DocumentUploadResponseSchema.parse(await repeated.json());
  expect(duplicate).toEqual({
    duplicate: true,
    document: initial.document,
    linkedEntries: [
      { id: entry.id, taxYearId: entry.taxYearId, jahr: 2024, kind: "offen", titel: "Testbeleg", datum: "2024-01-02" },
    ],
  });
  expect(writes).toBe(1);
  expect(objects.size).toBe(1);

  const listed = await request(prefix);
  expect(listed.headers.get("cache-control")).toBe("no-store");
  const listBody = await listed.json();
  expect(listBody).toEqual({
    documents: [{ ...initial.document, linkedEntries: duplicate.linkedEntries, linkedSubmission: false }],
  });
  expect(await (await request(prefix, {}, "Bob")).json()).toEqual({ documents: [] });
  expect((await request(path, { method: "DELETE" })).status).toBe(409);
  expect(
    (await entryRequest(`${yearPath}/${entry.id}`, "PUT", undefined, responseString(linkedBody, "updatedAt"))).status,
  ).toBe(200);

  const submission = database
    .insert(submissions)
    .values({
      taxYearId: entry.taxYearId,
      mode: "validiere",
      datenart: "ESt_2024",
      eingabenSha256: "test",
      ticket: crypto.randomUUID(),
      ericCode: 0,
      meldungen: [],
      protokollDocumentId: id,
    })
    .returning()
    .get();
  try {
    expect((await request(path, { method: "DELETE" })).status).toBe(409);
    const { documents } = DocumentListSchema.parse(await (await request(prefix)).json());
    expect(documents[0]).toMatchObject({ linkedEntries: [], linkedSubmission: true });
  } finally {
    database.$client.run("delete from submissions where id = ?", [submission.id]);
    database.$client.run("delete from tax_years where id = ?", [entry.taxYearId]);
  }

  failDelete = true;
  try {
    expect((await request(path, { method: "DELETE" })).status).toBe(500);
    expect((await request(`${path}/content`)).status).toBe(200);
  } finally {
    failDelete = false;
  }
  expect((await request(path, { method: "DELETE" })).status).toBe(204);
  expect(objects.size).toBe(0);
  expect((await request(`${path}/content`)).status).toBe(404);
});

test("promotes a duplicate receipt to class B without replacing its object", async () => {
  const file = new File([pdf, "\nPrivate"], "Privat.pdf", { type: "application/pdf" });
  const first = DocumentUploadResponseSchema.parse(await (await upload(file, "C")).json());
  const second = DocumentUploadResponseSchema.parse(await (await upload(file, "B")).json());
  expect(second).toEqual({ ...first, duplicate: true, document: { ...first.document, klasse: "B" } });
  expect(DocumentUploadResponseSchema.parse(await (await upload(file, "C")).json())).toEqual(second);
  expect(objects.size).toBe(1);
  expect((await request(`${prefix}/${first.document.id}`, { method: "DELETE" })).status).toBe(204);
});

test("cleans up the losing object from simultaneous uploads", async () => {
  const file = new File([pdf, "\nConcurrent"], "Gleichzeitig.pdf", { type: "application/pdf" });
  const previousWrites = writes;
  const firstWrite = Promise.withResolvers<void>();
  const secondWrite = Promise.withResolvers<void>();
  const releaseSecond = Promise.withResolvers<void>();
  const storedClasses: string[] = [];
  waitForConcurrentWrite = () => {
    if (writes - previousWrites === 1) {
      firstWrite.resolve();
      return secondWrite.promise;
    }
    secondWrite.resolve();
    return releaseSecond.promise;
  };
  const removeObject = storage.delete;
  const cleanup = spyOn(storage, "delete").mockImplementation(async (path) => {
    const row = database.query.documents.findFirst().sync();
    if (row) storedClasses.push(row.klasse);
    await removeObject(path);
  });
  const firstUpload = upload(file, "C");
  await Promise.race([firstWrite.promise, firstUpload]);
  const secondUpload = upload(file, "B");
  const firstResponse = await firstUpload.finally(releaseSecond.resolve);
  const secondResponse = await secondUpload.finally(() => {
    waitForConcurrentWrite = undefined;
    cleanup.mockRestore();
  });
  expect([firstResponse.status, secondResponse.status]).toEqual([201, 200]);
  const first = DocumentUploadResponseSchema.parse(await firstResponse.json());
  const second = DocumentUploadResponseSchema.parse(await secondResponse.json());
  expect(first.document.id).toBe(second.document.id);
  expect(second.duplicate).toBe(true);
  expect(second.document.klasse).toBe("B");
  expect(storedClasses).toEqual(["B"]);
  const persisted = DocumentUploadResponseSchema.parse(await (await upload(file, "C")).json());
  expect(persisted.document).toEqual(second.document);
  expect(writes - previousWrites).toBe(2);
  expect(objects.size).toBe(1);
  expect((await request(`${prefix}/${first.document.id}`, { method: "DELETE" })).status).toBe(204);
});

test.each([
  [pdf, "text/plain"],
  ["wrong content", "application/pdf"],
  ["RIFFnot-webp", "image/webp"],
  ["", "image/png"],
])("rejects invalid content or MIME %j (%s)", async (bytes, type) => {
  const response = await upload(new File([bytes], "invalid", { type }));
  expect(response.status).toBe(422);
  expect(objects.size).toBe(0);
});

test("rejects files above the upload limit", async () => {
  const bytes = new Uint8Array(DOCUMENT_MAX_BYTES + 1);
  bytes.set(new TextEncoder().encode(pdf));
  expect((await upload(new File([bytes], "oversize.pdf", { type: "application/pdf" }))).status).toBe(422);
  expect(objects.size).toBe(0);
});
