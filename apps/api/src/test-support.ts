import { afterAll, afterEach, beforeAll, beforeEach, expect, spyOn } from "bun:test";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { certificates, oauthClient, oauthClientResource, oauthResource } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { app } from "./app";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { database } from "./db";
import type { DocumentStorage } from "./services/documents";

const { API_URL, DATABASE_PATH } = parseEnv(process.env);
export const pin = "Geheim 123!";
export const sealed = Buffer.from("sealed certificate bytes");

export function insertCertificate(userId: string, values: Partial<typeof certificates.$inferInsert> = {}) {
  return database
    .insert(certificates)
    .values({ userId, label: "Zertifikat", test: false, validUntil: "20990101000000Z", pfxEnc: sealed, ...values })
    .returning()
    .get();
}

export function useTestDatabase() {
  beforeAll(async () => {
    if (DATABASE_PATH !== ":memory:") throw new Error("API tests require an in-memory database");
    migrateDatabase(database);
    // WHY: Better Auth caches signing keys and the MCP resource across test files.
    await auth.api.getJwks();
    database
      .insert(oauthResource)
      .values({ id: "mcp", identifier: mcpResource, name: "MCP" })
      .onConflictDoNothing()
      .run();
    database.$client.run("savepoint test_file");
  });
  beforeEach(() => {
    database.$client.run("savepoint test_case");
  });
  afterEach(() => {
    database.$client.run("rollback to test_case");
    database.$client.run("release test_case");
  });
  afterAll(() => {
    database.$client.run("rollback to test_file");
    database.$client.run("release test_file");
  });
}

export function request(path: string, init?: RequestInit) {
  return app.handle(new Request(new URL(path, API_URL).href, init));
}

export async function createSession(email: string, name: string) {
  const { internalAdapter, authCookies, secret } = await auth.$context;
  const user =
    (await internalAdapter.findUserByEmail(email))?.user ??
    (await internalAdapter.createUser({ email, name, emailVerified: true }, { method: "oauth" }));
  if (!user) throw new Error("Missing test user");
  const session = await internalAdapter.createSession(user.id);
  if (!session) throw new Error("Missing test session");
  const signature = await makeSignature(session.token, secret);
  const cookie = `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${signature}`)}`;
  return { user, cookie };
}

export async function createSessions() {
  const Alice = await createSession("alice@tax-tracker.local", "Alice");
  const Bob = await createSession("mcp@tax-tracker.local", "Bob");
  return { Alice, Bob };
}

export function registerMcpClient(
  clientId: string,
  redirectUri: string,
  options: Pick<typeof oauthClient.$inferInsert, "name" | "scopes" | "skipConsent" | "grantTypes">,
) {
  database
    .insert(oauthClient)
    .values({
      id: clientId,
      clientId,
      redirectUris: [redirectUri],
      tokenEndpointAuthMethod: "none",
      grantTypes: ["authorization_code"],
      requirePKCE: true,
      ...options,
    })
    .run();
  database.insert(oauthClientResource).values({ id: clientId, clientId, resourceId: mcpResource }).run();
}

export const authorizationEndpoint = "/api/auth/oauth2/authorize";
export const tokenEndpoint = "/api/auth/oauth2/token";
const verifier = "integration-pkce-verifier-01234567890-abcdefgh";

export function authorizationQuery(clientId: string, redirectUri: string, scopes?: string[]) {
  return new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    ...(scopes && { scope: scopes.join(" ") }),
    resource: mcpResource,
    code_challenge_method: "S256",
    code_challenge: new Bun.CryptoHasher("sha256").update(verifier).digest("base64url"),
  });
}

export function exchangeCode(clientId: string, redirectUri: string, callback: URL, address = "192.0.2.10") {
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();
  return request(tokenEndpoint, {
    method: "POST",
    headers: { "x-forwarded-for": address },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code: code!,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      resource: mcpResource,
    }),
  });
}

export function responseString(body: unknown, key: string): string {
  const value = body && typeof body === "object" ? Reflect.get(body, key) : undefined;
  if (typeof value !== "string") throw new Error(`Missing response field ${key}`);
  return value;
}

export async function mcpAccessToken(
  cookie: string,
  clientId: string,
  redirectUri: string,
  scopes = [mcpStatusScope],
): Promise<string> {
  const query = authorizationQuery(clientId, redirectUri, scopes);
  // WHY: route fixtures and OAuth tests share the same per-IP rate limit across files.
  const address = "192.0.2.11";
  const authorize = await request(`${authorizationEndpoint}?${query}`, {
    headers: { cookie, accept: "text/html", "x-forwarded-for": address },
  });
  const callback = new URL(authorize.headers.get("location") ?? "", oauthIssuer);
  const exchange = await exchangeCode(clientId, redirectUri, callback, address);
  expect(exchange.status).toBe(200);
  return responseString(await exchange.json(), "access_token");
}

export function captureLogs() {
  return (["log", "info", "warn", "error"] as const).map((method) =>
    spyOn(console, method).mockImplementation(() => {}),
  );
}

export function logOutput(logs: ReturnType<typeof captureLogs>) {
  return logs.flatMap((log) => log.mock.calls.flat()).join("\n");
}

export function memoryDocumentStorage(objects: Map<string, Uint8Array>): DocumentStorage {
  return {
    async write(key, bytes) {
      objects.set(key, bytes);
      return bytes.length;
    },
    file(key) {
      return {
        async bytes() {
          const bytes = objects.get(key);
          if (!bytes) throw new Error("Missing test object");
          return bytes;
        },
      };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}
