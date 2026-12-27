import { beforeAll, beforeEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import {
  DOCUMENT_MAX_BYTES,
  DocumentListSchema,
  DocumentUploadResponseSchema,
} from "@tax-tracker/shared/contracts/document";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { submissions } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import {
  authorizationEndpoint,
  authorizationQuery,
  captureLogs,
  logOutput,
  createSessions,
  exchangeCode,
  memoryDocumentStorage,
  registerMcpClient,
  request as oauth,
  responseString,
  useTestDatabase,
} from "../test-support";
import { Elysia } from "elysia";
import { app } from "../app";
import { oauthIssuer } from "../auth";
import { database } from "../db";
import { createUploadUrl } from "../services/document-uploads";
import type { DocumentStorage } from "../services/documents";
import { createDocumentRoutes } from "./documents";
import { entryRoutes } from "./entries";

useTestDatabase();

const { API_URL } = parseEnv(process.env);
const prefix = "/api/v1/documents";
const objects = new Map<string, Uint8Array>();
let writes = 0;
let failDelete = false;
let waitForConcurrentWrite: (() => Promise<void>) | undefined;

const memory = memoryDocumentStorage(objects);
const storage: DocumentStorage = {
  file: memory.file,
  async write(path, bytes) {
    writes++;
    await waitForConcurrentWrite?.();
    return memory.write(path, bytes);
  },
  async delete(path) {
    if (failDelete) throw new Error("Test storage unavailable");
    return memory.delete(path);
  },
};
const testApp = new Elysia().use(createDocumentRoutes(storage)).use(entryRoutes);
let sessions: Awaited<ReturnType<typeof createSessions>>;
const pdf = "%PDF-1.7\nTest receipt\n%%EOF";
const clientId = "documents-test-client";
const redirectUri = "https://example.com/callback";

beforeAll(async () => {
  sessions = await createSessions();
  registerMcpClient(clientId, redirectUri, { scopes: [mcpStatusScope] });
});

beforeEach(() => {
  writes = 0;
  objects.clear();
});

function request(path: string, init: RequestInit = {}, account: "Alice" | "Bob" | null = "Alice") {
  const headers = new Headers(init.headers);
  if (account) headers.set("cookie", sessions[account].cookie);
  return testApp.handle(new Request(new URL(path, API_URL).href, { ...init, headers }));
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

async function mcpAccessToken(cookie: string): Promise<string> {
  const query = authorizationQuery(clientId, redirectUri, [mcpStatusScope]);
  const authorize = await oauth(`${authorizationEndpoint}?${query}`, { headers: { cookie, accept: "text/html" } });
  const consentUrl = new URL(authorize.headers.get("location") ?? "", oauthIssuer);
  expect(consentUrl.pathname).toBe("/consent");
  const consent = await oauth("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { cookie, origin: oauthIssuer, "content-type": "application/json" },
    body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
  });
  expect(consent.status).toBe(200);
  const callback = new URL(responseString(await consent.json(), "url"));
  const exchange = await exchangeCode(clientId, redirectUri, callback);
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

  const token = await mcpAccessToken(sessions.Alice.cookie);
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
  const firstWrite = Promise.withResolvers<void>();
  const secondWrite = Promise.withResolvers<void>();
  const releaseSecond = Promise.withResolvers<void>();
  const storedClasses: string[] = [];
  waitForConcurrentWrite = () => {
    if (writes === 1) {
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
  expect(writes).toBe(2);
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

const uploadPath = `${prefix}/upload`;
function grant() {
  return new URL(createUploadUrl(sessions.Alice.user.id, clientId)).hash.slice(1);
}

function cardUpload(token: string, file = new File([pdf], "Rechnung.pdf", { type: "application/pdf" })) {
  const body = new FormData();
  body.append("file", file);
  return request(
    uploadPath,
    { method: "POST", headers: { authorization: `Bearer ${token}`, origin: "null" }, body },
    "Bob",
  );
}

test("only the issuing account gets one encrypted class C file, even on concurrent requests with another session", async () => {
  const token = grant();
  const results = await Promise.all([cardUpload(token), cardUpload(token)]);
  expect(results.map((response) => response.status).toSorted()).toEqual([204, 403]);
  expect(writes).toBe(1);
  expect(Buffer.from([...objects.values()][0]!).includes(pdf)).toBe(false);
  expect(await (await request(prefix, {}, "Bob")).json()).toEqual({ documents: [] });
  const {
    documents: [document],
  } = DocumentListSchema.parse(await (await request(prefix)).json());
  expect(document).toMatchObject({ klasse: "C", via: clientId, filename: "Rechnung.pdf" });
  const headers = { authorization: `Bearer ${grant()}` };
  const attempts = [
    [prefix, "GET"],
    [`${prefix}/${document!.id}/content`, "GET"],
    [`${prefix}/${document!.id}`, "DELETE"],
  ] as const;
  const responses = await Promise.all(attempts.map(([path, method]) => request(path, { method, headers }, null)));
  for (const response of responses) expect(response.status).toBe(401);
});

test("consumes failed attempts and rejects missing, wrong, used and expired grants before parsing", async () => {
  const used = grant();
  expect((await cardUpload(used, new File(["wrong"], "fake.pdf", { type: "application/pdf" }))).status).toBe(422);
  const expired = grant();
  setSystemTime(Date.now() + 300_000);
  try {
    await Promise.all(
      ["", "invalid", used, expired].map(async (token) => {
        const incoming = new Request(new URL(uploadPath, API_URL), {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: "{",
        });
        const result = await app.handle(incoming);
        expect(incoming.bodyUsed).toBe(false);
        expect(result.status).toBe(403);
        expect(await result.json()).toEqual({ message: "Ungültige Upload-Adresse." });
      }),
    );
  } finally {
    setSystemTime();
  }
});

test("limits unused addresses per account and frees expired slots", () => {
  const user = crypto.randomUUID();
  const issue = () => createUploadUrl(user, clientId);
  const addresses = new Set(Array.from({ length: 10 }, issue));
  expect(addresses.size).toBe(10);
  expect(issue).toThrow();
  expect(() => createUploadUrl(crypto.randomUUID(), clientId)).not.toThrow();
  setSystemTime(Date.now() + 300_000);
  try {
    expect(issue).not.toThrow();
  } finally {
    setSystemTime();
  }
});

test("never returns stored metadata for a duplicate and keeps class B private", async () => {
  const file = new File([pdf], "Bescheid geheim.pdf", { type: "application/pdf" });
  expect((await upload(file, "B")).status).toBe(201);
  const response = await cardUpload(grant());
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ message: "Diese Datei liegt bereits in der Web-App." });
  expect(writes).toBe(1);
  expect(await (await request(prefix)).json()).toMatchObject({ documents: [{ klasse: "B", filename: file.name }] });
});

test("accepts one file only and hides the authorization header on parse, validation and unexpected errors", async () => {
  const logs = captureLogs();
  const tokens = [grant(), grant(), grant()];
  try {
    const body = new FormData();
    for (const name of ["1", "2"]) body.append("file", new File([pdf], name, { type: "application/pdf" }));
    await Promise.all(
      ["{", body].map(async (payload, index) => {
        const response = await oauth(uploadPath, {
          method: "POST",
          headers: { authorization: `Bearer ${tokens[index]}` },
          body: payload,
        });
        expect(response.status).toBe(422);
        expect((await cardUpload(tokens[index]!)).status).toBe(403);
      }),
    );
    const fail = spyOn(Request.prototype, "formData").mockImplementationOnce(() => {
      throw new Error(tokens[2]);
    });
    try {
      const response = await oauth(uploadPath, {
        method: "POST",
        headers: { authorization: `Bearer ${tokens[2]}` },
        body,
      });
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain(tokens[2]!);
    } finally {
      fail.mockRestore();
    }
    expect(logOutput(logs)).toContain("request_failed");
    for (const token of tokens) expect(logOutput(logs)).not.toContain(token);
  } finally {
    for (const log of logs) log.mockRestore();
  }
});

test("allows credentialless CORS only for the card POST and its preflight", async () => {
  const headers = {
    origin: "null",
    "access-control-request-method": "POST",
    "access-control-request-headers": "authorization",
  };
  const preflight = await oauth(uploadPath, { method: "OPTIONS", headers });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("access-control-allow-methods")).toBe("POST");
  expect(preflight.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
  for (const response of [preflight, await cardUpload(grant()), await cardUpload("wrong")]) {
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.has("access-control-allow-credentials")).toBe(false);
  }
  await Promise.all(
    [prefix, uploadPath, "/mcp", "/health"].map(async (path) => {
      expect((await oauth(path, { headers })).headers.has("access-control-allow-origin")).toBe(false);
      if (path !== uploadPath)
        expect((await oauth(path, { headers, method: "OPTIONS" })).headers.has("access-control-allow-origin")).toBe(
          false,
        );
    }),
  );
});
