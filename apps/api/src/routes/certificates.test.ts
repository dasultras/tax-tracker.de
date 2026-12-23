import { afterAll, afterEach, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import {
  CERTIFICATE_MAX_BYTES,
  CertificateListSchema,
  CertificateSchema,
} from "@tax-tracker/shared/contracts/certificate";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { certificates } from "@tax-tracker/shared/db/schema";
import {
  captureLogs,
  createSessions,
  logOutput,
  mcpAccessToken,
  pin,
  registerMcpClient,
  request,
  sealed,
  useTestDatabase,
} from "../test-support";
import { database } from "../db";
import { acknowledgeEricNotice } from "../services/eric-notice";
import { setEricFetcher } from "../services/eric";

useTestDatabase();

const prefix = "/api/v1/certificates";
const clientId = "certificates-test-client";
const redirectUri = "https://example.com/certificates-callback";
const pfx = Buffer.from("personal PKCS#12 fixture bytes");
let sessions: Awaited<ReturnType<typeof createSessions>>;
let sealRequests: Array<Record<string, unknown>> = [];

function upload(fields: { file?: File; pin?: string; label?: string }, cookie = sessions.Alice.cookie) {
  const form = new FormData();
  if (fields.file) form.set("file", fields.file);
  if (fields.pin !== undefined) form.set("pin", fields.pin);
  if (fields.label !== undefined) form.set("label", fields.label);
  return request(prefix, { method: "POST", headers: { cookie }, body: form });
}

function storedCertificates(userId: string) {
  return database.$client
    .query<{ label: string; test: number; valid_until: string; pfx_enc: Uint8Array }, [string]>(
      "select label, test, valid_until, pfx_enc from certificates where user_id = ?",
    )
    .all(userId);
}

beforeAll(async () => {
  sessions = await createSessions();
  for (const { user } of Object.values(sessions)) acknowledgeEricNotice(user.id);
  registerMcpClient(clientId, redirectUri, {
    scopes: [mcpStatusScope],
    skipConsent: true,
    name: "Certificates fixture",
  });
});

beforeEach(() => {
  sealRequests = [];
  setEricFetcher(async (incoming) => {
    expect(new URL(incoming.url).pathname).toBe("/certificates/seal");
    const body = (await incoming.json()) as Record<string, unknown>;
    sealRequests.push(body);
    const bytes = Buffer.from(String(body.pfxBase64), "base64").toString();
    if (body.pin !== pin) return Response.json({ error: "Invalid certificate or PIN" }, { status: 422 });
    if (bytes.includes("organisation")) return Response.json({ error: "Unsupported certificate" }, { status: 422 });
    return Response.json({
      pfxEncBase64: sealed.toString("base64"),
      test: bytes.includes("test"),
      validUntil: "20280710092307Z",
    });
  });
});

afterEach(() => mock.restore());

afterAll(() => {
  setEricFetcher(fetch);
});

test("seals an uploaded certificate and stores only metadata and the sealed PFX", async () => {
  const logs = captureLogs();
  const response = await upload({ file: new File([pfx], "Mein\u200b Zertifikat/2028.pfx"), pin });
  const text = await response.text();

  expect(response.status).toBe(201);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = JSON.parse(text);
  expect(body).toEqual({
    id: expect.any(String),
    label: "Mein Zertifikat2028.pfx",
    test: false,
    validUntil: "2028-07-10T09:23:07Z",
    createdAt: expect.any(String),
  });
  expect(sealRequests).toEqual([{ pfxBase64: pfx.toString("base64"), pin, userId: sessions.Alice.user.id }]);

  const [row, ...rest] = storedCertificates(sessions.Alice.user.id);
  expect(rest).toEqual([]);
  expect(row).toMatchObject({ label: "Mein Zertifikat2028.pfx", test: 0, valid_until: "20280710092307Z" });
  expect(Buffer.from(row!.pfx_enc).equals(sealed)).toBe(true);

  const dump = Buffer.from(database.$client.serialize()).toString("latin1");
  const output = logOutput(logs);
  for (const data of [dump, output, text]) {
    expect(data).not.toContain(pin);
    expect(data).not.toContain(pfx.toString());
    expect(data).not.toContain(pfx.toString("base64"));
  }
});

test("lists own certificates newest first and keeps a custom label", async () => {
  expect((await upload({ file: new File([pfx], "alt.pfx"), pin, label: "  Altes Zertifikat " })).status).toBe(201);
  // Make ordering deterministic when both uploads land in the same timestamp tick.
  database.$client.run("update certificates set created_at = created_at - 1 where user_id = ?", [
    sessions.Alice.user.id,
  ]);
  const testCertificate = new File([Buffer.from("test certificate")], "test-softidnr-pse.pfx");
  expect((await upload({ file: testCertificate, pin, label: "" })).status).toBe(201);
  expect((await upload({ file: new File([pfx], "bob.pfx"), pin }, sessions.Bob.cookie)).status).toBe(201);

  const response = await request(prefix, { headers: { cookie: sessions.Alice.cookie } });
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { certificates: list } = CertificateListSchema.parse(await response.json());
  expect(list.map(({ label, test: isTest }) => ({ label, test: isTest }))).toEqual([
    { label: "test-softidnr-pse.pfx", test: true },
    { label: "Altes Zertifikat", test: false },
  ]);
});

test("rejects a wrong PIN, an organisation certificate, invalid PINs and oversized files without echoing the PIN", async () => {
  const logs = captureLogs();
  const responses = [
    await upload({ file: new File([pfx], "a.pfx"), pin: "falsch" }),
    await upload({ file: new File([Buffer.from("organisation certificate")], "org.pfx"), pin }),
  ];
  const before = sealRequests.length;
  responses.push(
    await upload({ file: new File([pfx], "a.pfx"), pin: "pinü-geheim" }),
    await upload({ file: new File([pfx], "a.pfx"), pin: "" }),
    await upload({ file: new File([new Uint8Array(CERTIFICATE_MAX_BYTES + 1)], "big.pfx"), pin }),
    await upload({ file: new File([], "empty.pfx"), pin }),
    await upload({ pin }),
  );
  expect(sealRequests.length).toBe(before);
  expect(responses.map(({ status }) => status)).toEqual([422, 422, 422, 422, 422, 422, 422]);
  const bodies = await Promise.all(responses.map((response) => response.text()));
  expect(JSON.parse(bodies[0]!)).toEqual({ message: "Zertifikat oder Passwort stimmt nicht." });
  expect(JSON.parse(bodies[1]!).message).toContain("persönliches Software-Zertifikat");
  const output = logOutput(logs);
  for (const data of [...bodies, output]) {
    for (const secret of [pin, "falsch", "pinü-geheim"]) expect(data).not.toContain(secret);
  }
  expect(storedCertificates(sessions.Alice.user.id)).toEqual([]);
});

test("deletes only own certificates", async () => {
  const alice = CertificateSchema.parse(await (await upload({ file: new File([pfx], "a.pfx"), pin })).json());
  const bob = CertificateSchema.parse(
    await (await upload({ file: new File([pfx], "b.pfx"), pin }, sessions.Bob.cookie)).json(),
  );
  const remove = (id: string) =>
    request(`${prefix}/${id}`, { method: "DELETE", headers: { cookie: sessions.Alice.cookie } });

  expect((await remove(bob.id)).status).toBe(403);
  expect((await remove("missing")).status).toBe(404);
  const deleted = await remove(alice.id);
  expect(deleted.status).toBe(204);
  expect(deleted.headers.get("cache-control")).toBe("no-store");
  expect(
    database.query.certificates
      .findMany()
      .sync()
      .map(({ id }) => id),
  ).toEqual([bob.id]);
});

test("accepts only web sessions, never MCP bearer tokens", async () => {
  const [stored] = database
    .insert(certificates)
    .values({
      userId: sessions.Alice.user.id,
      label: "x",
      test: false,
      validUntil: "20280710092307Z",
      pfxEnc: sealed,
    })
    .returning()
    .all();
  const authorization = `Bearer ${await mcpAccessToken(sessions.Alice.cookie, clientId, redirectUri)}`;
  const form = new FormData();
  form.set("file", new File([pfx], "a.pfx"));
  form.set("pin", pin);

  const responses = await Promise.all([
    request(prefix),
    request(prefix, { headers: { authorization } }),
    request(prefix, { method: "POST", headers: { authorization }, body: form }),
    request(`${prefix}/${stored!.id}`, { method: "DELETE", headers: { authorization } }),
  ]);
  expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
  expect(sealRequests).toEqual([]);
  expect(database.query.certificates.findMany().sync()).toHaveLength(1);
});
