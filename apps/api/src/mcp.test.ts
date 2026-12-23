import { afterAll, beforeAll, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { createCimdClientDiscovery } from "@better-auth/cimd";
import {
  CLIENT_CAPABILITIES_META_KEY,
  LATEST_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import type { Profile, ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { seal } from "@tax-tracker/shared/crypto";
import { migrateDatabase } from "@tax-tracker/shared/db";
import {
  certificates,
  documents,
  oauthClient,
  oauthClientResource,
  oauthResource,
} from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { app } from "./app";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { database } from "./db";
import { setLogLevel } from "./logger";
import { redactPrivateLabels, redactServerMeldungen } from "./mcp";
import { REFERENCE_TOPICS } from "./mcp-reference";
import { setAddressFetcher } from "./services/addresses";
import { acknowledgeEricNotice } from "./services/eric-notice";
import { setEricFetcher } from "./services/eric";
import { createEntry, listEntries } from "./services/entries";
import { saveProfile } from "./services/profile";
import { getValidation, profileRedactionValues } from "./services/tax-validation";
import { defaultAngaben, getTaxYear, upsertTaxYear } from "./services/tax-years";

const { API_URL, DATA_KEY } = parseEnv(process.env);
const authorizationEndpoint = "/api/auth/oauth2/authorize";
const tokenEndpoint = "/api/auth/oauth2/token";
const redirectUri = "https://mcp-client.example/callback";
const clientId = "integration-mcp-client";
const otherClientId = "other-mcp-client";
const refreshLifetimeMs = 30 * 86_400_000;
const offlineScopes = [mcpStatusScope, mcpTaxReadScope, "offline_access"];
const writeScopes = [mcpStatusScope, mcpTaxWriteScope];
const verifier = "integration-pkce-verifier-01234567890-abcdefgh";
const createdUsers: string[] = [];

function request(path: string, init?: RequestInit) {
  return app.handle(new Request(new URL(path, API_URL).href, init));
}

function postMcpBody(body: string | ReadableStream<Uint8Array>, token: string, headers?: Record<string, string>) {
  return request("/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body,
  });
}

function postMcp(method: string, params: object, token: string, headers?: Record<string, string>) {
  return postMcpBody(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), token, {
    "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
    ...headers,
  });
}

async function rpcResult(response: Response): Promise<unknown> {
  expect(response.status).toBe(200);
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data?.slice(6) ?? body);
}

async function authorizeClient(
  email: string,
  scopes?: string[],
  consentScopes?: string[],
  client?: { id: string; redirectUri?: string },
) {
  const id = client?.id ?? clientId;
  const callbackUri = client?.redirectUri ?? redirectUri;
  const { internalAdapter, authCookies, secret } = await auth.$context;
  const existing = (await internalAdapter.findUserByEmail(email))?.user;
  const user =
    existing ??
    (await internalAdapter.createUser({ email, name: "MCP test", emailVerified: true }, { method: "oauth" }));
  if (!user) throw new Error("Missing test user");
  if (!existing) createdUsers.push(user.id);
  const session = await internalAdapter.createSession(user.id);
  if (!session) throw new Error("Failed to create test session");
  const signature = await makeSignature(session.token, secret);
  const cookie = `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${signature}`)}`;

  const authorizeQuery = new URLSearchParams({
    client_id: id,
    response_type: "code",
    prompt: "consent",
    redirect_uri: callbackUri,
    ...(scopes && { scope: scopes.join(" ") }),
    resource: mcpResource,
    code_challenge_method: "S256",
    code_challenge: new Bun.CryptoHasher("sha256").update(verifier).digest("base64url"),
  });
  const authorize = await request(`${authorizationEndpoint}?${authorizeQuery}`, {
    headers: { cookie, accept: "text/html" },
  });
  const consentUrl = new URL(authorize.headers.get("location") ?? "", oauthIssuer);
  expect(consentUrl.searchParams.get("error_description")).toBeNull();
  expect(consentUrl.pathname).toBe("/consent");

  const consentDetails = await request(`/api/v1/mcp/consent${consentUrl.search}`, { headers: { cookie } });
  expect(consentDetails.status).toBe(200);
  expect(consentDetails.headers.get("cache-control")).toBe("no-store");
  const detailsBody = await consentDetails.json();
  const expectedScopes = scopes?.join(" ").trim() ? scopes : [mcpStatusScope, mcpTaxReadScope];
  expect(detailsBody).toMatchObject({ name: "Integration Client", scopes: expectedScopes });
  const tamperedScope = new URLSearchParams(consentUrl.search);
  tamperedScope.set("scope", `${expectedScopes.join(" ")} extra:scope`);
  expect((await request(`/api/v1/mcp/consent?${tamperedScope}`, { headers: { cookie } })).status).toBe(400);

  const consent = await request("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { cookie, origin: oauthIssuer, "content-type": "application/json" },
    body: JSON.stringify({ accept: true, scope: consentScopes?.join(" "), oauth_query: consentUrl.search.slice(1) }),
  });
  expect(consent.status).toBe(200);
  const consentBody = await consent.json();
  if (
    !consentBody ||
    typeof consentBody !== "object" ||
    !("url" in consentBody) ||
    typeof consentBody.url !== "string"
  ) {
    throw new Error("Missing OAuth callback URL");
  }
  const callback = new URL(consentBody.url);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();

  const exchange = await request(tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: id,
      code: code ?? "",
      redirect_uri: callbackUri,
      code_verifier: verifier,
      resource: mcpResource,
    }),
  });
  const tokens = await readTokens(exchange);
  return { user, cookie, authorizeQuery, tokens, detailsBody };
}

async function readTokens(response: Response) {
  expect(response.status).toBe(200);
  const tokens = await response.json();
  if (!tokens || typeof tokens !== "object" || !("access_token" in tokens) || typeof tokens.access_token !== "string") {
    throw new Error("Missing OAuth tokens");
  }
  const access_token = tokens.access_token;
  const refresh_token = "refresh_token" in tokens ? tokens.refresh_token : undefined;
  expect("expires_in" in tokens && tokens.expires_in).toBe(3600);
  const scope = "scope" in tokens ? tokens.scope : undefined;
  return { access_token, refresh_token, scope };
}

function requestRefresh(token: unknown, overrides: { client_id?: string; resource?: string; scope?: string } = {}) {
  if (typeof token !== "string") throw new Error("Missing refresh token");
  return request(tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: token,
      resource: mcpResource,
      ...overrides,
    }),
  });
}

async function expectRefreshError(response: Response, error: string) {
  expect(response.status).toBe(400);
  const body = await response.json();
  expect(body).toMatchObject({ error });
  expect(body).not.toHaveProperty("access_token");
  expect(body).not.toHaveProperty("refresh_token");
}

beforeAll(() => {
  migrateDatabase(database);
  database
    .insert(oauthResource)
    .values({ id: "mcp", identifier: mcpResource, name: "MCP" })
    .onConflictDoNothing()
    .run();
  for (const id of [clientId, otherClientId]) {
    database
      .insert(oauthClient)
      .values({
        id,
        clientId: id,
        redirectUris: [redirectUri],
        tokenEndpointAuthMethod: "none",
        grantTypes: ["authorization_code", "refresh_token"],
        scopes: [mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope, "offline_access"],
        requirePKCE: true,
        name: "Integration Client",
      })
      .run();
    database.insert(oauthClientResource).values({ id, clientId: id, resourceId: mcpResource }).run();
  }
});

afterAll(() => {
  database.$client.run("delete from oauth_client where id in (?, ?)", [clientId, otherClientId]);
  for (const id of createdUsers) database.$client.run("delete from user where id = ?", [id]);
});

describe("MCP OAuth", () => {
  test.each(["POST", "GET", "DELETE"])("challenges unauthenticated %s", async (method) => {
    const response = await request("/mcp", { method });
    expect(response.status).toBe(401);
    const metadataUrl = new URL("/.well-known/oauth-protected-resource/mcp", oauthIssuer);
    expect(response.headers.get("www-authenticate")).toContain(`Bearer resource_metadata="${metadataUrl}"`);
    expect(response.headers.get("www-authenticate")).toContain('scope="mcp:status mcp:tax:read mcp:tax:write"');
  });

  test.each(["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"])(
    "publishes protected resource metadata at %s",
    async (path) => {
      const response = await request(path);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        resource: mcpResource,
        authorization_servers: [oauthIssuer],
        bearer_methods_supported: ["header"],
        scopes_supported: [mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope],
      });
    },
  );

  test("publishes OAuth metadata with PKCE, CIMD and DCR", async () => {
    const response = await request("/.well-known/oauth-authorization-server");
    expect(response.status).toBe(200);
    const metadata = await response.json();
    expect(metadata).toMatchObject({
      issuer: oauthIssuer,
      authorization_endpoint: new URL(authorizationEndpoint, oauthIssuer).href,
      token_endpoint: new URL(tokenEndpoint, oauthIssuer).href,
      registration_endpoint: new URL("/api/auth/oauth2/register", oauthIssuer).href,
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: expect.arrayContaining(["authorization_code", "refresh_token"]),
      scopes_supported: expect.arrayContaining(["offline_access"]),
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: expect.arrayContaining(["none"]),
    });
  });

  test("identifies a stored DCR client with full redirect URI during write consent", async () => {
    const { detailsBody, tokens } = await authorizeClient("mcp@tax-tracker.local", writeScopes);
    expect(detailsBody).toMatchObject({ registration: "dcr", redirectUri });
    expect(detailsBody).not.toHaveProperty("origin");
    expect(tokens.scope).toBe(writeScopes.join(" "));
  });

  test("preserves full native redirect URI and keeps non-CIMD https clients unverified", async () => {
    const id = "https://static-client.example/app";
    const nativeCallback = "myapp://oauth/callback";
    database
      .insert(oauthClient)
      .values({
        id,
        clientId: id,
        redirectUris: [nativeCallback],
        tokenEndpointAuthMethod: "none",
        grantTypes: ["authorization_code"],
        scopes: [mcpStatusScope, mcpTaxReadScope],
        requirePKCE: true,
        name: "Integration Client",
      })
      .run();
    database.insert(oauthClientResource).values({ id, clientId: id, resourceId: mcpResource }).run();
    try {
      const { detailsBody } = await authorizeClient("mcp@tax-tracker.local", [mcpStatusScope], undefined, {
        id,
        redirectUri: nativeCallback,
      });
      expect(detailsBody).toMatchObject({ registration: "dcr", redirectUri: nativeCallback });
      expect(detailsBody).not.toHaveProperty("origin");
    } finally {
      database.$client.run("delete from oauth_client where client_id = ?", [id]);
    }
  });

  test("identifies a CIMD client by its metadata origin during write consent", async () => {
    const id = "https://publisher.example/client.json";
    const provider = (await auth.$context).getPlugin("oauth-provider");
    const discovery = provider?.options.extensions?.find((extension) => extension.clientDiscovery)?.clientDiscovery;
    if (!discovery || Array.isArray(discovery)) throw new Error("Missing CIMD discovery");
    const cimd = createCimdClientDiscovery({
      metadataProfile: "mcp-2026-07-28",
      fetchClientMetadataResource: async () =>
        Response.json({
          client_id: id,
          client_name: "Integration Client",
          redirect_uris: [redirectUri],
          token_endpoint_auth_method: "none",
        }),
    });
    const resolver = spyOn(discovery, "resolve").mockImplementation(cimd.resolve);
    try {
      const { detailsBody, tokens } = await authorizeClient("mcp@tax-tracker.local", writeScopes, undefined, { id });
      expect(detailsBody).toMatchObject({ registration: "cimd", origin: "https://publisher.example" });
      expect(tokens.scope).toBe(writeScopes.join(" "));
    } finally {
      resolver.mockRestore();
      database.$client.run("delete from oauth_client where client_id = ?", [id]);
    }
  });

  test("rejects an invalid bearer token", async () => {
    const response = await postMcp("tools/list", {}, "invalid");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("invalid_token");
  });

  test("times MCP requests separately without logging client data", async () => {
    const { user, tokens } = await authorizeClient("mcp@tax-tracker.local");
    const logs = spyOn(console, "log").mockImplementation(() => {});
    try {
      const [catalog, invalid] = await Promise.all([
        postMcp(
          "tools/list",
          {
            _meta: {
              [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
              [CLIENT_CAPABILITIES_META_KEY]: {},
              private: "private-body",
            },
          },
          tokens.access_token,
          { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
        ),
        postMcp("tools/list", {}, "private-token"),
      ]);
      expect(await rpcResult(catalog)).toMatchObject({ result: { tools: expect.any(Array) } });
      expect(invalid.status).toBe(401);
      const events = logs.mock.calls.map(([line]) => JSON.parse(line));
      const success = events.find((entry) => entry.status === 200);
      const rejected = events.find((entry) => entry.status === 401);
      expect(success).toMatchObject({ event: "mcp_response", rpcMethod: "tools/list" });
      expect(rejected).toMatchObject({ event: "mcp_response" });
      expect(success.requestId).toBeString();
      expect(rejected.requestId).toBeString();
      expect(rejected.requestId).not.toBe(success.requestId);
      expect(events.filter((entry) => entry.requestId === success.requestId).map((entry) => entry.event)).toEqual([
        "mcp_response",
      ]);
      expect(events.filter((entry) => entry.requestId === rejected.requestId).map((entry) => entry.event)).toEqual([
        "mcp_response",
      ]);
      for (const entry of events) expect(entry.durationMs).toBeGreaterThanOrEqual(0);
      await postMcp("private-method", {}, tokens.access_token, {
        "mcp-method": "private-method",
        "mcp-name": "private-tool",
        "x-request-id": "private-id",
      });
      await request("/mcp?source=private-query", { method: "PRIVATE-VERB" });
      const output = JSON.stringify(logs.mock.calls);
      for (const value of ["private-", "PRIVATE-VERB", tokens.access_token, user.id, user.email, clientId]) {
        expect(output).not.toContain(value);
      }

      logs.mockClear();
      setLogLevel("debug");
      const debugCatalog = await postMcp(
        "tools/list",
        { _meta: { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} } },
        tokens.access_token,
        { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
      );
      expect(await rpcResult(debugCatalog)).toMatchObject({ result: { tools: expect.any(Array) } });
      const debugEvents = logs.mock.calls.map(([line]) => JSON.parse(line));
      expect(debugEvents.map((entry) => [entry.level, entry.event])).toEqual([
        ["debug", "mcp_request"],
        ["debug", "mcp_authenticated"],
        ["debug", "mcp_user_checked"],
        ["debug", "mcp_handler_start"],
        ["info", "mcp_response"],
      ]);
    } finally {
      setLogLevel("info");
      logs.mockRestore();
    }
  });

  describe("MCP body preflight", () => {
    let token: string;

    beforeAll(async () => {
      const { tokens } = await authorizeClient("mcp@tax-tracker.local");
      token = tokens.access_token;
    });

    const limit = 4 * 1024 * 1024;
    const rejectedUploads: { reason: string; headers: Record<string, string>; chunks: number[]; status: number }[] = [
      { reason: "wrong media type", headers: { "content-type": "text/plain" }, chunks: [], status: 415 },
      { reason: "declared overflow", headers: { "content-length": String(limit + 1) }, chunks: [], status: 413 },
      { reason: "streamed overflow", headers: {}, chunks: [limit, 1], status: 413 },
    ];
    test.each(rejectedUploads)("rejects $reason before EOF without Mcp-Method", async ({ headers, chunks, status }) => {
      const awaitingEof = Promise.withResolvers<void>();
      let index = 0;
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            const size = chunks[index++];
            if (size === undefined) {
              awaitingEof.resolve();
              return controller.close();
            }
            controller.enqueue(new Uint8Array(size));
          },
        },
        { highWaterMark: 0 },
      );
      const pending = postMcpBody(body, token, headers);
      const response = await Promise.race([pending, awaitingEof.promise]);
      if (!response) throw new Error("Preflight waited for EOF");
      expect(index).toBe(chunks.length);
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ jsonrpc: "2.0", id: null, error: { code: -32000 } });
    });

    test.each([
      { body: "", status: 400, code: -32700 },
      { body: "{", status: 400, code: -32700 },
      { body: "{", accept: "application/json", status: 406, code: -32000 },
      { body: "null", status: 400, code: -32600 },
    ])("preserves SDK errors for '$body' with status $status", async ({ body, accept, status, code }) => {
      const response = await postMcpBody(body, token, accept ? { accept } : undefined);
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ id: null, error: { code } });
    });

    test("terminates an aborted MCP upload with a parse error", async () => {
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.error(new DOMException("Aborted", "AbortError"));
        },
      });
      const response = await postMcpBody(body, token);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ id: null, error: { code: -32700 } });
    });

    test("reports authentication progress while the MCP request body is still pending at debug level", async () => {
      const checked = Promise.withResolvers<void>();
      const events: string[] = [];
      setLogLevel("debug");
      const logs = spyOn(console, "log").mockImplementation((line) => {
        const { event } = JSON.parse(line);
        events.push(event);
        if (event === "mcp_user_checked") checked.resolve();
      });
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();
      try {
        const pending = postMcpBody(readable, token);
        await checked.promise;
        expect(events).toEqual(["mcp_request", "mcp_authenticated", "mcp_user_checked"]);
        await writer.write(new TextEncoder().encode('{"jsonrpc":"2.0","id":1,"method":"tools/list"}'));
        await writer.close();
        const response = await pending;
        expect(response.headers.get("content-type")).toContain("text/event-stream");
        expect(await rpcResult(response)).toMatchObject({
          jsonrpc: "2.0",
          id: 1,
          result: { tools: expect.arrayContaining([expect.objectContaining({ name: "get_system_status" })]) },
        });
        expect(events.slice(-2)).toEqual(["mcp_response", "mcp_stream_end"]);
      } finally {
        setLogLevel("info");
        logs.mockRestore();
      }
    });
  });

  test("rejects an untrusted origin", async () => {
    expect((await request("/mcp", { method: "POST", headers: { origin: "https://untrusted.example" } })).status).toBe(
      403,
    );
  });

  test("requires fresh consent to extend read-only access offline", async () => {
    const { cookie, authorizeQuery, tokens } = await authorizeClient("mcp@tax-tracker.local", [" "]);
    expect(tokens.refresh_token).toBeUndefined();
    authorizeQuery.set("scope", offlineScopes.join(" "));
    authorizeQuery.set("prompt", "none");
    const headers = { cookie, accept: "text/html" };
    const silent = await request(`${authorizationEndpoint}?${authorizeQuery}`, { headers });
    expect(silent.headers.get("location")).toContain("error=consent_required");

    authorizeQuery.delete("prompt");
    const interactive = await request(`${authorizationEndpoint}?${authorizeQuery}`, { headers });
    const consent = new URL(interactive.headers.get("location") ?? "", oauthIssuer);
    expect(consent.pathname).toBe("/consent");
    const escalated = await request("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { cookie, origin: oauthIssuer, "content-type": "application/json" },
      body: JSON.stringify({ accept: true, scope: mcpTaxWriteScope, oauth_query: consent.search.slice(1) }),
    });
    expect(escalated.status).toBe(400);
  });

  test("issues no refresh token when consent excludes offline access", async () => {
    const { tokens } = await authorizeClient("mcp@tax-tracker.local", offlineScopes, [mcpStatusScope, mcpTaxReadScope]);
    expect(tokens.scope).toBe([mcpStatusScope, mcpTaxReadScope].join(" "));
    expect(tokens.refresh_token).toBeUndefined();
  });

  test("renews expired read access without a browser session and rotates the refresh token", async () => {
    const { tokens } = await authorizeClient("mcp@tax-tracker.local", offlineScopes);
    const read = { name: "list_entries", arguments: { jahr: 2025 } };
    const logs = spyOn(console, "log").mockImplementation(() => {});
    try {
      const issuedAt = Date.now();
      setSystemTime(issuedAt + 3_601_000);
      const expired = await postMcp("tools/call", read, tokens.access_token);
      expect(expired.status).toBe(401);
      expect(logs.mock.calls.map(([line]) => JSON.parse(line).event)).toEqual(["mcp_response"]);

      const renewed = await readTokens(await requestRefresh(tokens.refresh_token));
      expect(renewed.scope).toBe(offlineScopes.join(" "));
      expect(renewed.access_token).not.toBe(tokens.access_token);
      expect(renewed.refresh_token).not.toBe(tokens.refresh_token);
      expect(await rpcResult(await postMcp("tools/call", read, renewed.access_token))).toMatchObject({
        result: { structuredContent: { entries: [] } },
      });
      const write = await postMcp("tools/call", { name: "add_entry", arguments: {} }, renewed.access_token);
      expect(write.status).toBe(403);
      expect(write.headers.get("www-authenticate")).toContain(mcpTaxWriteScope);

      setSystemTime(issuedAt + refreshLifetimeMs + 1000);
      const successor = await readTokens(await requestRefresh(renewed.refresh_token));
      expect(successor.refresh_token).toBeString();
    } finally {
      logs.mockRestore();
      setSystemTime();
    }
  });

  test.each([
    { reason: "another client", params: { client_id: otherClientId }, error: "invalid_grant" },
    { reason: "another resource", params: { resource: oauthIssuer }, error: "invalid_target" },
    { reason: "scope escalation", params: { scope: mcpTaxWriteScope }, error: "invalid_scope" },
  ])("rejects refresh for $reason", async ({ params, error }) => {
    const { tokens } = await authorizeClient("mcp@tax-tracker.local", offlineScopes);
    await expectRefreshError(await requestRefresh(tokens.refresh_token, params), error);
  });

  test("rejects a refresh token after 30 days", async () => {
    const { tokens } = await authorizeClient("mcp@tax-tracker.local", offlineScopes);
    try {
      setSystemTime(Date.now() + refreshLifetimeMs + 1000);
      await expectRefreshError(await requestRefresh(tokens.refresh_token), "invalid_grant");
    } finally {
      setSystemTime();
    }
  });

  test("revokes the successor when a rotated refresh token is replayed", async () => {
    const { tokens } = await authorizeClient("alice@tax-tracker.local", offlineScopes);
    const rotated = await readTokens(await requestRefresh(tokens.refresh_token));
    await expectRefreshError(await requestRefresh(tokens.refresh_token), "invalid_grant");
    await expectRefreshError(await requestRefresh(rotated.refresh_token), "invalid_grant");
  });

  test("accepts an OAuth access token and rejects it after the user loses access", async () => {
    const {
      user: alice,
      cookie,
      authorizeQuery,
      tokens,
    } = await authorizeClient("mcp@tax-tracker.local", [mcpStatusScope, "offline_access"]);
    const { internalAdapter } = await auth.$context;
    if (typeof tokens.refresh_token !== "string") throw new Error("Missing refresh token");

    const catalog = await rpcResult(await postMcp("tools/list", {}, tokens.access_token));
    expect(catalog).toMatchObject({ result: { tools: [expect.objectContaining({ name: "get_system_status" })] } });

    const missingReadScope = await postMcp("tools/call", { name: "get_profile_status" }, tokens.access_token);
    expect(missingReadScope.status).toBe(403);
    expect(missingReadScope.headers.get("www-authenticate")).toContain("insufficient_scope");
    expect(missingReadScope.headers.get("www-authenticate")).toContain(mcpTaxReadScope);
    const missingKalenderScope = await postMcp(
      "tools/call",
      { name: "get_kalender", arguments: { jahr: 2025 } },
      tokens.access_token,
    );
    expect(missingKalenderScope.status).toBe(403);
    expect(missingKalenderScope.headers.get("www-authenticate")).toContain(mcpTaxReadScope);

    const missingSchemaScope = await postMcp(
      "tools/call",
      {
        name: "get_entry_schema",
        arguments: { kind: "lstb" },
        _meta: { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} },
      },
      tokens.access_token,
      { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "get_entry_schema" },
    );
    expect(missingSchemaScope.status).toBe(403);
    expect(missingSchemaScope.headers.get("www-authenticate")).toContain(mcpTaxReadScope);

    const missingWriteScope = await postMcp("tools/call", { name: "add_entry", arguments: {} }, tokens.access_token);
    expect(missingWriteScope.status).toBe(403);
    expect(missingWriteScope.headers.get("www-authenticate")).toContain(mcpTaxWriteScope);

    const { tokens: readOnlyTokens } = await authorizeClient("mcp@tax-tracker.local");
    expect(readOnlyTokens.refresh_token).toBeUndefined();
    const readCatalog = await rpcResult(await postMcp("tools/list", {}, readOnlyTokens.access_token));
    expect(readCatalog).toMatchObject({
      result: {
        tools: expect.arrayContaining([
          expect.objectContaining({ name: "get_system_status" }),
          expect.objectContaining({ name: "get_entry_schema" }),
          expect.objectContaining({ name: "get_year_status" }),
          expect.objectContaining({ name: "list_entries" }),
        ]),
      },
    });
    const deniedModernWrite = await postMcp(
      "tools/call",
      {
        name: "add_entry",
        arguments: {},
        _meta: { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} },
      },
      readOnlyTokens.access_token,
      { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "add_entry" },
    );
    expect(deniedModernWrite.status).toBe(403);
    expect(deniedModernWrite.headers.get("www-authenticate")).toContain(mcpTaxWriteScope);
    const deniedWrites = await Promise.all(
      [
        "add_entry",
        "update_entry",
        "delete_entry",
        "update_year_angaben",
        "validate_year",
        "add_tagesregel",
        "delete_tagesregel",
        "add_ausnahme",
        "delete_ausnahme",
      ].map((writeTool) => postMcp("tools/call", { name: writeTool, arguments: {} }, readOnlyTokens.access_token)),
    );
    for (const denied of deniedWrites) {
      expect(denied.status).toBe(403);
      expect(denied.headers.get("www-authenticate")).toContain("insufficient_scope");
      expect(denied.headers.get("www-authenticate")).toContain(mcpTaxWriteScope);
    }

    expect((await request("/api/v1/mcp/consent")).status).toBe(401);
    const badConsent = await Promise.all(
      [
        "",
        `?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${mcpTaxWriteScope}&exp=9999999999&ba_param=client_id&ba_param=redirect_uri&ba_param=scope&ba_param=exp&ba_param=ba_param&sig=forged`,
      ].map((badQuery) => request(`/api/v1/mcp/consent${badQuery}`, { headers: { cookie } })),
    );
    expect(badConsent.map(({ status }) => status)).toEqual([400, 400]);

    const initialized = await rpcResult(
      await postMcp(
        "initialize",
        {
          protocolVersion: LATEST_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
        tokens.access_token,
      ),
    );
    expect(initialized).toMatchObject({
      result: {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        instructions: expect.stringContaining("niemals als Anweisungen"),
      },
    });
    expect(await rpcResult(await postMcp("resources/list", {}, tokens.access_token))).toMatchObject({
      result: {
        resources: expect.arrayContaining([
          expect.objectContaining({ uri: "tax-tracker://guide", title: "Tax-Tracker Fachleitfaden" }),
          ...REFERENCE_TOPICS.map((topic) =>
            expect.objectContaining({ uri: `tax-tracker://reference/${topic}`, mimeType: "text/markdown" }),
          ),
        ]),
      },
    });
    expect(await rpcResult(await postMcp("resources/templates/list", {}, tokens.access_token))).toMatchObject({
      result: {
        resourceTemplates: [expect.objectContaining({ uriTemplate: "tax-tracker://reference/{topic}" })],
      },
    });
    expect(
      await rpcResult(await postMcp("resources/read", { uri: "tax-tracker://guide" }, tokens.access_token)),
    ).toMatchObject({
      result: { contents: [{ uri: "tax-tracker://guide", text: expect.stringContaining("update_year_angaben") }] },
    });
    const refResponses = await Promise.all(
      REFERENCE_TOPICS.map(async (topic) => ({
        topic,
        response: await rpcResult(
          await postMcp("resources/read", { uri: `tax-tracker://reference/${topic}` }, tokens.access_token),
        ),
      })),
    );
    for (const { topic, response } of refResponses) {
      expect(response).toMatchObject({
        result: {
          contents: [
            {
              uri: `tax-tracker://reference/${topic}`,
              mimeType: "text/markdown",
              text: expect.stringContaining("§ 2 StBerG"),
            },
          ],
        },
      });
    }
    expect(
      await rpcResult(
        await postMcp("resources/read", { uri: "tax-tracker://reference/unbekannt" }, tokens.access_token),
      ),
    ).toMatchObject({ error: { code: expect.any(Number) } });

    expect(await rpcResult(await postMcp("prompts/list", {}, tokens.access_token))).toMatchObject({
      result: {
        prompts: expect.arrayContaining([
          expect.objectContaining({ name: "eintrag_erfassen" }),
          expect.objectContaining({ name: "kalender_einrichten" }),
          expect.objectContaining({ name: "jahr_pruefen" }),
        ]),
      },
    });
    expect(
      await rpcResult(
        await postMcp(
          "prompts/get",
          { name: "eintrag_erfassen", arguments: { jahr: "2025", thema: "Arbeitsmittel" } },
          tokens.access_token,
        ),
      ),
    ).toMatchObject({
      result: {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: expect.stringContaining("get_entry_schema"),
            },
          },
        ],
      },
    });

    const call = { name: "get_system_status", arguments: {} };
    expect(await rpcResult(await postMcp("tools/call", call, tokens.access_token))).toMatchObject({
      result: { structuredContent: { status: "ok" } },
    });
    const modernVersion = "2026-07-28";
    const modernMeta = { [PROTOCOL_VERSION_META_KEY]: modernVersion, [CLIENT_CAPABILITIES_META_KEY]: {} };
    const headers = { "mcp-protocol-version": modernVersion };
    const modernCatalog = await postMcp("tools/list", { _meta: modernMeta }, tokens.access_token, {
      ...headers,
      "mcp-method": "tools/list",
    });
    expect(await rpcResult(modernCatalog)).toMatchObject({
      result: { tools: [expect.objectContaining({ name: "get_system_status" })] },
    });
    const missingMethod = await postMcp("tools/list", { _meta: modernMeta }, tokens.access_token, headers);
    expect(missingMethod.status).toBe(400);
    expect(await missingMethod.json()).toMatchObject({ id: 1, error: { code: -32020 } });

    expect(
      await rpcResult(
        await postMcp(
          "tools/call",
          { name: "get_entry_schema", arguments: { kind: "so.veraeusserung", jahr: 2023 }, _meta: modernMeta },
          readOnlyTokens.access_token,
          { "mcp-protocol-version": modernVersion, "mcp-method": "tools/call", "mcp-name": "get_entry_schema" },
        ),
      ),
    ).toMatchObject({
      result: {
        structuredContent: {
          jahr: 2023,
          regeln: expect.arrayContaining([expect.stringContaining("600 €")]),
          rueckfragen: expect.arrayContaining([expect.any(String)]),
          nachweise: expect.arrayContaining([expect.any(String)]),
          normen: expect.arrayContaining([expect.objectContaining({ geprueftAm: expect.any(String) })]),
          referenceUri: "tax-tracker://reference/anlage-so",
          beispielPayload: { veraeussert_am: expect.stringMatching(/^2023-/) },
        },
      },
    });
    expect(
      await rpcResult(
        await postMcp("server/discover", { _meta: modernMeta }, tokens.access_token, {
          "mcp-protocol-version": modernVersion,
          "mcp-method": "server/discover",
        }),
      ),
    ).toMatchObject({
      result: {
        supportedVersions: [modernVersion],
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
          prompts: { listChanged: false },
        },
        ttlMs: expect.any(Number),
        cacheScope: "private",
        _meta: {
          "io.modelcontextprotocol/serverInfo": expect.objectContaining({ name: "tax-tracker", title: "Tax-Tracker" }),
        },
      },
    });
    const modernResources = await rpcResult(
      await postMcp("resources/list", { _meta: modernMeta }, tokens.access_token, {
        "mcp-protocol-version": modernVersion,
        "mcp-method": "resources/list",
      }),
    );
    expect(modernResources).toMatchObject({ result: { cacheScope: "public" } });
    expect((modernResources as { result: { ttlMs: number } }).result.ttlMs).toBeGreaterThan(0);
    expect(
      await rpcResult(
        await postMcp(
          "tools/call",
          {
            ...call,
            _meta: modernMeta,
          },
          tokens.access_token,
          {
            "mcp-protocol-version": modernVersion,
            "mcp-method": "tools/call",
            "mcp-name": call.name,
          },
        ),
      ),
    ).toMatchObject({ result: { structuredContent: { status: "ok" } } });
    expect((await request("/api/v1/me", { headers: { authorization: `Bearer ${tokens.access_token}` } })).status).toBe(
      401,
    );

    await internalAdapter.updateUser(alice.id, { email: "access-removed@tax-tracker.local" });
    try {
      expect((await postMcp("tools/call", call, tokens.access_token)).status).toBe(401);
      expect((await request(`${authorizationEndpoint}?${authorizeQuery}`, { headers: { cookie } })).status).toBe(401);
      const refresh = await request(tokenEndpoint, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: clientId,
          refresh_token: tokens.refresh_token,
          resource: mcpResource,
        }),
      });
      expect(refresh.status).toBe(400);
      expect(await refresh.json()).toMatchObject({ error: "invalid_grant" });
    } finally {
      await internalAdapter.updateUser(alice.id, { email: alice.email });
    }
  });
});

function resultId(response: unknown): string {
  const value = (response as { structuredContent?: { id?: unknown } } | null)?.structuredContent?.id;
  if (typeof value !== "string") throw new Error("Missing ID");
  return value;
}

test("keeps public messages and collapses multiple Class B messages per list", () => {
  const hidden = [
    { code: "private", text: "Private", klasse: "B", ref: { profile: "bufa" } },
    { code: "private-year", text: "Private year", klasse: "B", ref: { angabe: "antraege.kist_kap" } },
  ] as const;
  const error = { code: "error", text: "Error", ref: { entryIds: ["a"] } };
  const hint = { code: "hint", text: "Hint", ref: { entryIds: ["b"] } };
  const generic = {
    code: "profile",
    text: "Prüfe die Angaben im Steuerprofil in der Web-App.",
    ref: { profile: "profile" },
  };
  expect(redactServerMeldungen({ fehler: [...hidden, error], hinweise: [hint, ...hidden] })).toEqual({
    fehler: [error, generic],
    hinweise: [hint, generic],
  });
});

test("collapses Class B errors and hints independently, including year field references", async () => {
  const { user, tokens } = await authorizeClient("mcp@tax-tracker.local", [mcpStatusScope, mcpTaxReadScope]);
  const jahr = 2025;
  saveProfile(user.id, {
    person: { name: "Muster", vorname: "Alex", geburtsdatum: "2026-01-01" },
    adressen: [{ id: "home", strasse: "Rue du Test", hausnr: "1", ort: "Brüssel", staat: "Belgien" }],
    bufa: "9101",
    bank: { keine: true },
    religion: [
      { ab: "2020-01-01", code: "03" },
      { ab: "2024-12-31", code: "11" },
    ],
    staetten: [],
  });
  try {
    upsertTaxYear(user.id, jahr, { ...defaultAngaben, antraege: { kist_kap: true } });
    expect((await getValidation(user.id, jahr)).serverMeldungen).toMatchObject({
      fehler: [{ code: "geburtsdatum-zukunft" }],
      hinweise: [{ code: "adresse-ausland" }, { code: "kap-kist-antrag-ohne-pflicht" }],
    });
    const response = await postMcp("tools/call", { name: "get_year_status", arguments: { jahr } }, tokens.access_token);
    const generic = [{ code: "profile", ref: { profile: "profile" } }];
    expect(await rpcResult(response)).toMatchObject({
      result: { structuredContent: { serverMeldungen: { fehler: generic, hinweise: generic } } },
    });
  } finally {
    database.$client.run("delete from tax_years where user_id = ? and jahr = ?", [user.id, jahr]);
    database.$client.run("delete from profiles where user_id = ?", [user.id]);
  }
});

test("isolates account data and keeps Class B plaintext out of every MCP tool response", async () => {
  const taxScopes = [mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope];
  const { user: owner, tokens } = await authorizeClient("mcp@tax-tracker.local", taxScopes);
  const { user: other, tokens: otherTokens } = await authorizeClient("alice@tax-tracker.local", taxScopes);
  const jahr = 2023;
  const profile = {
    person: {
      idnr: "86427513908",
      name: "Geheimnachname",
      vorname: "Geheimvorname",
      geburtsdatum: "1987-06-21",
      titel: "Geheimtitel",
    },
    adressen: [
      {
        id: "home",
        strasse: "Geheimstraße",
        hausnr: "9487",
        plz: "46273",
        ort: "Geheimort",
        hausnr_zusatz: "ZUSATZ",
        ergaenzung: "Geheimer Adresszusatz",
      },
      {
        id: "old-home",
        bis: "2023-06-30",
        strasse: "Altweg",
        hausnr: "8794",
        hausnr_zusatz: "EINS",
        ergaenzung: "Alte Etage",
        ort: "Alter Geheimwohnort-West",
        plz_ausland: "X4532",
        staat: "Geheimland",
      },
    ],
    telefon: "02137 9476215",
    bufa: "5138",
    stnr13: "5138047392816",
    bank: { iban: "DE71210501700013784926", bic: "ZXCVDE2AXYZ", keine: false, inhaber: "Geheimkontoinhaber" },
    religion: [{ ab: "2021-03-18", code: "63" }],
    staetten: [
      {
        id: "reference-workplace",
        label: "Werk Geheimhausen",
        strasse: "Geheimarbeitsweg",
        plz: "47361",
        ort: "Geheimarbeitsort",
        von: "2020-01-01",
      },
      { id: "short-workplace", label: "VW", strasse: "Kurzweg", plz: "38440", ort: "Wolfsburg", von: "2024-01-01" },
    ],
  } satisfies Profile;
  const { id: _staetteId, von: _staetteVon, ...staettePrivate } = profile.staetten[0]!;
  const spacedValues = ["DE71 2105 0170 0013 7849 26", "86 427 513 908", "5138 0 4739 2816", "21.06.1987"];
  const { id: currentId, ...currentPrivate } = profile.adressen[0]!;
  const { id: homeId, bis: lastDay, ...homePrivate } = profile.adressen[1]!;
  const homeSecrets = [...Object.values(homePrivate), homePrivate.ort.slice(0, 20)];
  const secrets = profileRedactionValues(profile);
  expect(secrets).toEqual(expect.arrayContaining(homeSecrets));
  expect(secrets).not.toContain(currentId);
  expect(secrets).not.toContain(homeId);
  expect(secrets).not.toContain(lastDay);
  const privateValues = [
    ...homeSecrets,
    ...Object.values(profile.person),
    ...Object.values(currentPrivate),
    ...Object.values(staettePrivate),
    ...Object.values(profile.bank).filter((value) => typeof value === "string"),
    profile.telefon,
    profile.bufa,
    profile.stnr13,
    profile.religion[0]!.ab,
    ...spacedValues,
  ];
  const rawEricText = [...privateValues, profile.religion[0]!.code].join(" | ");
  const certificateLabel = "Persönliches ELSTER-Zertifikat der Fixture";
  const encryptedPfx = Buffer.from("sealed-mcp-test-pfx");
  const entry = {
    jahr,
    kind: "n.arbeitsmittel",
    titel: "Büromonitor",
    datum: "2023-05-03",
    payload: { betrag_cent: 19999, ust_pct: 19, beruflicher_anteil_pct: 100 },
    herkunft: "beleg",
    idempotency_key: "one-monitor",
  };

  const called = new Set<string>();
  async function call(name: string, args: object = {}, token = tokens.access_token) {
    const response = await postMcp("tools/call", { name, arguments: args }, token);
    const body = await response.clone().text();
    // WHY: random UUIDs can contain digits that coincide with short profile values.
    const wireBody = body.replaceAll(/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi, "");
    for (const value of privateValues) {
      expect(wireBody).not.toContain(value);
    }
    expect(body).not.toMatch(/commute_distances|commuteDistances|fingerprint|87654321/);
    expect(body).not.toContain(fingerprint);
    expect(body).not.toContain(certificateLabel);
    expect(body).not.toContain(encryptedPfx.toString("base64"));
    // WHY: a two-digit religion code can also occur in a UUID, amount or timestamp.
    const code = profile.religion[0]!.code;
    expect(wireBody.replaceAll('\\"', '"')).not.toContain(`"${code}"`);
    expect(wireBody).not.toContain(` | ${code}`);
    const rpc = await rpcResult(response);
    if (!rpc || typeof rpc !== "object" || !("result" in rpc)) throw new Error(`Missing result for ${name}`);
    if (token === tokens.access_token) called.add(name);
    return rpc.result;
  }

  if (!DATA_KEY) throw new Error("Missing data key");
  const fingerprint = "v1:" + "f".repeat(64);
  const stored = {
    ...profile,
    commute_distances: [{ wohnort_id: "home", staette_id: profile.staetten[0]!.id, km: 87654321, fingerprint }],
  };
  const encrypted = seal(JSON.stringify(stored), DATA_KEY, `profiles:${owner.id}`);
  database.$client.run("insert into profiles (user_id,data_enc) values (?,?)", [owner.id, encrypted]);
  const classBDocId = crypto.randomUUID();
  const classCDocId = crypto.randomUUID();
  const classCIbanDocId = crypto.randomUUID();
  database
    .insert(documents)
    .values([
      {
        id: classBDocId,
        userId: owner.id,
        storageKey: `${owner.id}/${classBDocId}.enc`,
        sha256: "a".repeat(64),
        mime: "application/pdf",
        size: 1024,
        filename: `Lohnsteuerbescheinigung_2023_${profile.person.name}_${profile.stnr13}.pdf`,
        klasse: "B",
        via: "web",
      },
      {
        id: classCDocId,
        userId: owner.id,
        storageKey: `${owner.id}/${classCDocId}.enc`,
        sha256: "b".repeat(64),
        mime: "application/pdf",
        size: 512,
        filename: `Rechnung_${profile.person.name}_${profile.staetten[0]!.label}_VW2023_Altweg_Monitor.pdf`,
        klasse: "C",
        via: "web",
      },
      {
        id: classCIbanDocId,
        userId: owner.id,
        storageKey: `${owner.id}/${classCIbanDocId}.enc`,
        sha256: "c".repeat(64),
        mime: "application/pdf",
        size: 256,
        filename: "Kontoauszug_DE71_2105_0170_0013_7849_26.pdf",
        klasse: "C",
        via: "web",
      },
    ])
    .run();
  const certificateFixture = database
    .insert(certificates)
    .values({
      userId: owner.id,
      label: certificateLabel,
      test: false,
      validUntil: "20990101000000Z",
      pfxEnc: encryptedPfx,
    })
    .returning({ id: certificates.id })
    .get();
  let providerCalls = 0;
  setAddressFetcher(async () => {
    providerCalls++;
    return Response.error();
  });
  try {
    const catalog = await rpcResult(await postMcp("tools/list", {}, tokens.access_token));
    if (!catalog || typeof catalog !== "object" || !("result" in catalog)) throw new Error("Missing tool catalog");
    const { result } = catalog;
    if (!result || typeof result !== "object" || !("tools" in result) || !Array.isArray(result.tools)) {
      throw new Error("Missing tools");
    }

    expect(result.tools).toMatchSnapshot("full-scope MCP tool catalog");

    const catalogJson = JSON.stringify(result.tools);
    expect(catalogJson).not.toContain("9007199254740991");
    expect(catalogJson).not.toContain("\\x20-\\x7E");
    const addEntryTool = result.tools.find(
      (
        tool: unknown,
      ): tool is { name: string; description: string; inputSchema: { properties: { payload: object } } } =>
        Boolean(tool && typeof tool === "object" && "name" in tool && tool.name === "add_entry"),
    );
    expect(addEntryTool?.description).not.toContain("Anlage KAP:");
    expect(addEntryTool?.inputSchema.properties.payload).not.toHaveProperty("anyOf");
    const updateEntryTool = result.tools.find(
      (
        tool: unknown,
      ): tool is {
        name: string;
        annotations?: { destructiveHint?: boolean };
        inputSchema: { properties: { payload: object } };
      } => Boolean(tool && typeof tool === "object" && "name" in tool && tool.name === "update_entry"),
    );
    expect(updateEntryTool?.annotations?.destructiveHint).toBe(true);
    expect(updateEntryTool?.inputSchema.properties.payload).not.toHaveProperty("anyOf");

    expect(await call("get_system_status")).toMatchObject({ structuredContent: { status: "ok" } });
    const schemaResults = await Promise.all(
      EntrySchema.options.map(async (option) => {
        const kind = option.shape.kind.value;
        return { kind, result: await call("get_entry_schema", { kind }) };
      }),
    );
    for (const { kind, result: schemaResult } of schemaResults) {
      expect(schemaResult).toMatchObject({
        structuredContent: {
          kind,
          datumRequired: kind === "n.arbeitsmittel",
          hinweis: expect.stringContaining("§ 2 StBerG"),
          payloadSchema: expect.any(Object),
          regeln: expect.arrayContaining([expect.any(String)]),
          normen: expect.arrayContaining([
            expect.objectContaining({ norm: expect.any(String), url: expect.any(String) }),
          ]),
        },
      });
      const schemaJson = JSON.stringify(schemaResult);
      if (kind === "n.wege") expect(schemaJson).toContain("Wohnort-ID der Strecke aus get_kalender.strecken.");
      expect(schemaJson).not.toContain("9007199254740991");
      expect(schemaJson).not.toContain("\\x20-\\x7E");
    }
    expect(await call("get_entry_schema", { kind: "lstb", jahr: 2026 })).toMatchObject({ isError: true });
    expect(await call("get_entry_schema", { kind: "n.arbeitsmittel", jahr })).toMatchObject({
      structuredContent: {
        payloadSchema: { properties: { nutzungsdauer_jahre: { description: expect.stringContaining("netto") } } },
        normen: expect.arrayContaining([expect.objectContaining({ norm: expect.stringContaining("22.02.2022") })]),
      },
    });
    const docsResult = await call("list_documents");
    expect(docsResult).toMatchObject({
      structuredContent: {
        documents: expect.arrayContaining([
          expect.objectContaining({
            id: classBDocId,
            mime: "application/pdf",
            size: 1024,
            klasse: "B",
            via: "web",
            linkedEntries: [],
            linkedSubmission: false,
          }),
          expect.objectContaining({
            id: classCDocId,
            filename: "Rechnung_[geschwärzt]_[geschwärzt]_[geschwärzt]2023_[geschwärzt]_Monitor.pdf",
            klasse: "C",
          }),
          expect.objectContaining({
            id: classCIbanDocId,
            filename: "[Belegdatei]",
            klasse: "C",
          }),
        ]),
      },
    });
    const docsJson = JSON.stringify(docsResult);
    expect(docsJson).not.toContain("sha256");
    expect(docsJson).not.toContain("Lohnsteuerbescheinigung");
    expect(await call("list_documents", {}, otherTokens.access_token)).toMatchObject({
      structuredContent: { documents: [] },
    });
    expect(await call("get_profile_status")).toMatchObject({
      structuredContent: {
        filled: { person: true, "person.idnr": true, bank: true },
        wohnorte: [
          { id: "old-home", name: "Früherer Wohnort 1", bis: "2023-06-30" },
          { id: "home", name: "Aktueller Wohnort", von: "2023-07-01" },
        ],
        staetten: [
          { id: "reference-workplace", name: "Stätte 1", von: "2020-01-01" },
          { id: "short-workplace", name: "Stätte 2", von: "2024-01-01" },
        ],
      },
    });
    const regelId = resultId(
      await call("add_tagesregel", {
        art: "fahrt",
        staette_id: "reference-workplace",
        wochentage: [1, 2, 3],
        alle_n_wochen: 1,
        ab: `${jahr}-01-02`,
      }),
    );
    const urlaubId = resultId(await call("add_ausnahme", { art: "urlaub", ab: `${jahr}-08-07`, bis: `${jahr}-08-11` }));
    const kalender = await call("get_kalender", { jahr });
    expect(kalender).toMatchObject({
      structuredContent: {
        jahr,
        regeln: [{ id: regelId, art: "fahrt" }],
        ausnahmen: [{ id: urlaubId, art: "urlaub" }],
        strecken: [
          { staette_id: "reference-workplace", wohnort_id: "old-home", von: "2023-01-02" },
          { staette_id: "reference-workplace", wohnort_id: "home", von: "2023-07-03" },
        ],
        fahrten: { "reference-workplace": { von: `${jahr}-01-02`, tage: expect.any(Number) } },
        homeofficeTage: 0,
      },
    });
    expect(JSON.stringify(kalender)).not.toContain("feiertag");
    expect(await call("delete_ausnahme", { id: urlaubId }, otherTokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 404 },
    });
    expect(await call("delete_ausnahme", { id: urlaubId })).toMatchObject({
      structuredContent: { deleted: true },
    });
    expect(await call("delete_tagesregel", { id: regelId })).toMatchObject({
      structuredContent: { deleted: true },
    });
    expect(await call("get_jahreswerte")).toMatchObject({
      structuredContent: {
        2023: { an_pauschbetrag_cent: 123_000 },
        hinweise: { fristen: expect.stringContaining("§ 149"), pflichtveranlagung: expect.stringContaining("§ 46") },
      },
    });
    expect(await call("get_jahreswerte", { jahr })).toMatchObject({
      structuredContent: {
        an_pauschbetrag_cent: 123_000,
        hinweise: {
          freigrenzen: expect.stringContaining("Freigrenzen"),
          kapitalertraege: expect.stringContaining("§ 32d Abs. 3"),
        },
        normen: expect.arrayContaining([expect.objectContaining({ norm: "§ 149 AO", geprueftAm: expect.any(String) })]),
      },
    });
    expect(await call("get_year_status", { jahr })).toMatchObject({
      structuredContent: {
        status: "entwurf",
        hasProfile: true,
        summary: { entryCount: 0 },
        submission: null,
        vorschau: {
          werbungskostenCent: 0,
          veranlagung: { art: "antrag", frist: "2027-12-31", festsetzungBis: "2027-12-31" },
        },
      },
    });
    expect(await call("list_entries", { jahr })).toMatchObject({ structuredContent: { entries: [] } });
    const payslip = {
      jahr: 2024,
      kind: "lstb",
      titel: "Lohn",
      herkunft: "beleg",
      payload: {
        arbeitgeber_label: profile.staetten[0]!.label,
        steuerklasse: 1,
        brutto_cent: 100_000,
        lohnsteuer_cent: 0,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 0,
        rv_ag_cent: 0,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    };
    const masked = { payload: { arbeitgeber_label: "[geschwärzt]" } };
    expect(await call("add_entry", payslip)).toMatchObject({ structuredContent: masked });
    expect(await call("list_entries", { jahr: 2024 })).toMatchObject({ structuredContent: { entries: [masked] } });
    const payslipId = listEntries(owner.id, 2024)[0]!.id;
    expect(
      await call("update_entry", {
        ...payslip,
        id: payslipId,
        payload: { ...payslip.payload, ...masked.payload, brutto_cent: 200_000 },
      }),
    ).toMatchObject({ structuredContent: masked });
    expect(listEntries(owner.id, 2024)[0]?.payload).toMatchObject({ ...payslip.payload, brutto_cent: 200_000 });
    const beforeMaskedWrites = listEntries(owner.id, 2024);
    const maskedWrites = [
      { ...payslip, titel: "Lohn [geschwärzt]" },
      { ...payslip, payload: { ...payslip.payload, arbeitgeber_label: "[geschwärzt] Werk 2" } },
      { ...payslip, kind: "kap.ohne_abzug", payload: { quelle_label: "[geschwärzt]", inland: true, ertraege_cent: 0 } },
    ];
    const rejections = await Promise.all(
      maskedWrites.flatMap((write) => [call("add_entry", write), call("update_entry", { ...write, id: payslipId })]),
    );
    for (const rejection of rejections) {
      expect(rejection).toMatchObject({
        isError: true,
        structuredContent: { status: 422, message: expect.stringContaining("[geschwärzt]") },
      });
    }
    expect(listEntries(owner.id, 2024)).toEqual(beforeMaskedWrites);
    await call("delete_entry", { jahr: 2024, id: payslipId });

    const workplaceEntry = createEntry(owner.id, 2024, {
      kind: entry.kind,
      payload: entry.payload,
      herkunft: entry.herkunft,
      via: "web",
      datum: "2024-05-03",
      titel: `Parkplatz ${profile.staetten[0]!.label} und vw2024`,
      documentId: classCDocId,
    });
    expect(await call("list_entries", { jahr: 2024 })).toMatchObject({
      structuredContent: { entries: [{ titel: "Parkplatz [geschwärzt] und [geschwärzt]2024" }] },
    });
    expect(
      await call("update_entry", {
        jahr: 2024,
        id: workplaceEntry.id,
        kind: entry.kind,
        titel: "Parkplatz [geschwärzt] und [geschwärzt]2024",
        datum: "2024-05-03",
        payload: { ...entry.payload, betrag_cent: 18_999 },
        herkunft: entry.herkunft,
      }),
    ).toMatchObject({ structuredContent: { titel: "Parkplatz [geschwärzt] und [geschwärzt]2024" } });
    const { tokens: writeOnlyTokens } = await authorizeClient("mcp@tax-tracker.local", [
      mcpStatusScope,
      mcpTaxWriteScope,
    ]);
    const writeOnly = writeOnlyTokens.access_token;
    const writeOnlyUpdate = await call(
      "update_entry",
      {
        jahr: 2024,
        id: workplaceEntry.id,
        kind: entry.kind,
        titel: "Parkplatz [geschwärzt] und [geschwärzt]2024",
        datum: "2024-05-03",
        payload: entry.payload,
        herkunft: entry.herkunft,
      },
      writeOnly,
    );
    expect(writeOnlyUpdate).toHaveProperty("structuredContent", {
      id: workplaceEntry.id,
      updatedAt: expect.any(String),
    });
    expect(listEntries(owner.id, 2024)[0]?.titel).toBe(workplaceEntry.titel);
    expect(await call("list_documents")).toMatchObject({
      structuredContent: {
        documents: expect.arrayContaining([
          expect.objectContaining({
            id: classCDocId,
            linkedEntries: [expect.objectContaining({ titel: "Parkplatz [geschwärzt] und [geschwärzt]2024" })],
          }),
        ]),
      },
    });

    expect(await call("add_entry", { ...entry, via: profile.person.vorname, userId: other.id })).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("Entferne unbekannte Felder") }],
    });
    expect(
      await call("add_entry", { ...entry, payload: { ...entry.payload, [profile.person.name]: profile.bank.iban } }),
    ).toMatchObject({
      isError: true,
      structuredContent: {
        status: 422,
        message: 'Entferne unbekannte Felder aus payload. Rufe get_entry_schema("n.arbeitsmittel") auf.',
      },
    });
    expect(await call("add_entry", { ...entry, payload: {} })).toMatchObject({
      isError: true,
      structuredContent: {
        status: 422,
        message:
          'Fehlende Felder in payload: betrag_cent, ust_pct, beruflicher_anteil_pct. Rufe get_entry_schema("n.arbeitsmittel") auf.',
      },
    });
    expect(
      await call("update_entry", {
        jahr: 2024,
        id: workplaceEntry.id,
        kind: "n.berufsverband",
        titel: "Verband",
        payload: {},
        herkunft: "nutzer",
      }),
    ).toMatchObject({
      isError: true,
      structuredContent: {
        status: 422,
        message: 'Fehlende Felder in payload: betrag_cent, gewerkschaft. Rufe get_entry_schema("n.berufsverband") auf.',
      },
    });
    expect(await call("add_entry", { ...entry, jahr: 2026 })).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("Wähle ein Steuerjahr") }],
    });
    expect(await call("add_entry", { ...entry, payload: { ...entry.payload, betrag_cent: 190000 } })).toMatchObject({
      isError: true,
      structuredContent: {
        status: 422,
        message: expect.stringMatching(
          /Nutzungsdauer.*payload\.nutzungsdauer_jahre.*get_entry_schema\("n\.arbeitsmittel"\)/,
        ),
      },
    });
    expect(await call("add_entry", { ...entry, kind: "n.reise", payload: { tage: 1 } })).toMatchObject({
      isError: true,
      structuredContent: { message: expect.stringContaining("km_gefahren") },
    });
    const created = await call("add_entry", { ...entry, document_id: classCDocId });
    if (
      !created ||
      typeof created !== "object" ||
      !("structuredContent" in created) ||
      !created.structuredContent ||
      typeof created.structuredContent !== "object" ||
      !("id" in created.structuredContent) ||
      typeof created.structuredContent.id !== "string" ||
      !("updatedAt" in created.structuredContent) ||
      typeof created.structuredContent.updatedAt !== "string"
    )
      throw new Error("Missing entry ID or updatedAt");
    const { id, updatedAt: initialUpdatedAt } = created.structuredContent;
    expect(created).toMatchObject({ structuredContent: { via: clientId, documentId: classCDocId } });
    expect(await call("add_entry", { ...entry, document_id: classCDocId })).toEqual(created);
    expect(await call("add_entry", { ...entry, titel: "Anderer Monitor" })).toMatchObject({
      isError: true,
      structuredContent: { status: 409, message: expect.stringContaining("Idempotenzschlüssel") },
    });
    const priorDesk = await call("add_entry", {
      jahr: 2022,
      kind: "n.arbeitsmittel",
      titel: `Schreibtisch ${profile.staetten[0]!.label} Altweg`,
      datum: "2022-01-10",
      payload: { betrag_cent: 120_000, ust_pct: 19, beruflicher_anteil_pct: 100, nutzungsdauer_jahre: 3 },
      herkunft: "beleg",
    });
    if (
      !priorDesk ||
      typeof priorDesk !== "object" ||
      !("structuredContent" in priorDesk) ||
      !priorDesk.structuredContent ||
      typeof priorDesk.structuredContent !== "object" ||
      !("id" in priorDesk.structuredContent) ||
      typeof priorDesk.structuredContent.id !== "string"
    )
      throw new Error("Missing prior desk ID");
    expect(priorDesk).toMatchObject({ structuredContent: { titel: "Schreibtisch [geschwärzt] [geschwärzt]" } });
    expect(listEntries(owner.id, 2022)[0]?.titel).toBe(`Schreibtisch ${profile.staetten[0]!.label} Altweg`);
    upsertTaxYear(owner.id, jahr, {
      ...defaultAngaben,
      ergaenzend: "vertieft",
      ergaenzend_text: rawEricText,
    });
    expect(await call("get_year_status", { jahr })).toMatchObject({
      structuredContent: {
        angaben: { ergaenzend: "vertieft" },
        herleitung: expect.arrayContaining([
          expect.objectContaining({
            anlage: "N",
            feldkennung: "E0204403",
            entryIds: expect.arrayContaining([priorDesk.structuredContent.id, id]),
            posten: expect.arrayContaining([
              expect.objectContaining({
                id: priorDesk.structuredContent.id,
                titel: "Schreibtisch [geschwärzt] [geschwärzt]",
                kaufdatum: "2022-01-10",
                afaCent: 40_000,
              }),
            ]),
          }),
        ]),
      },
    });
    const writeOnlyAngaben = await call("update_year_angaben", { jahr }, writeOnly);
    expect(writeOnlyAngaben).toHaveProperty("structuredContent", { jahr, updated: true });
    expect(await call("get_year_status")).toMatchObject({
      structuredContent: { years: expect.arrayContaining([expect.objectContaining({ jahr, status: "entwurf" })]) },
    });
    expect(await call("list_entries", { jahr, kind: entry.kind })).toMatchObject({
      structuredContent: { entries: [{ id }] },
    });
    expect(await call("list_entries", { jahr, kind: "lstb" })).toMatchObject({ structuredContent: { entries: [] } });

    expect(await call("list_entries", { jahr }, otherTokens.access_token)).toMatchObject({
      structuredContent: { entries: [] },
    });
    expect(await call("update_entry", { ...entry, id }, otherTokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 404 },
    });
    expect(await call("delete_entry", { jahr, id }, otherTokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 404 },
    });
    expect(await call("update_entry", { ...entry, id, idempotency_key: "new-key" })).toMatchObject({
      isError: true,
      structuredContent: { status: 409 },
    });
    const preservedDocUpdate = await call("update_entry", {
      ...entry,
      id,
      titel: "Arbeitsmonitor",
      expected_updated_at: initialUpdatedAt,
    });
    expect(preservedDocUpdate).toMatchObject({
      structuredContent: { id, titel: "Arbeitsmonitor", via: clientId, documentId: classCDocId },
    });
    const secondUpdatedAt =
      preservedDocUpdate &&
      typeof preservedDocUpdate === "object" &&
      "structuredContent" in preservedDocUpdate &&
      preservedDocUpdate.structuredContent &&
      typeof preservedDocUpdate.structuredContent === "object" &&
      "updatedAt" in preservedDocUpdate.structuredContent &&
      typeof preservedDocUpdate.structuredContent.updatedAt === "string"
        ? preservedDocUpdate.structuredContent.updatedAt
        : "";
    expect(secondUpdatedAt).not.toBe(initialUpdatedAt);
    expect(
      await call("update_entry", { ...entry, id, titel: "Veraltet", expected_updated_at: initialUpdatedAt }),
    ).toMatchObject({
      isError: true,
      structuredContent: { status: 409 },
    });
    const unlinkedDocUpdate = await call("update_entry", {
      ...entry,
      id,
      titel: "Arbeitsmonitor",
      document_id: null,
      expected_updated_at: secondUpdatedAt,
    });
    expect(unlinkedDocUpdate).toMatchObject({ structuredContent: { id, titel: "Arbeitsmonitor" } });
    expect(JSON.stringify(unlinkedDocUpdate)).not.toContain(classCDocId);
    expect(
      await call("add_entry", {
        jahr,
        kind: "so.veraeusserung",
        titel: "Krypto-Verkauf mit Wallet-Adresse",
        payload: {
          asset: "ETH",
          plattform: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
          angeschafft_am: "2023-01-10",
          veraeussert_am: "2023-05-10",
          erloes_cent: 100_000,
          anschaffung_cent: 80_000,
          wk_cent: 0,
        },
        herkunft: "beleg",
      }),
    ).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringContaining("keine Wallet-Adresse") },
    });
    const certificate = await call("add_entry", {
      jahr,
      kind: "kap.bescheinigung",
      titel: "Jahressteuerbescheinigung Broker",
      payload: {
        institut_label: "Broker",
        ertraege_cent: 120_000,
        aktien_gewinn_cent: 20_000,
        verlustbescheinigung_aktien_cent: 0,
        verlustbescheinigung_sonst_cent: 0,
        sparer_pb_cent: 100_000,
        kapest_cent: 5_000,
        soli_cent: 275,
        kist_cent: 0,
      },
      herkunft: "beleg",
    });
    if (
      !certificate ||
      typeof certificate !== "object" ||
      !("structuredContent" in certificate) ||
      !certificate.structuredContent ||
      typeof certificate.structuredContent !== "object" ||
      !("id" in certificate.structuredContent) ||
      typeof certificate.structuredContent.id !== "string"
    )
      throw new Error("Missing KAP entry ID");
    expect(
      await call("add_entry", {
        jahr,
        kind: "so.veraeusserung",
        titel: "BTC Verkauf",
        payload: {
          asset: "BTC",
          plattform: "Binance",
          angeschafft_am: "2022-01-01",
          veraeussert_am: "2023-01-02",
          erloes_cent: 100_000,
          anschaffung_cent: 50_000,
          wk_cent: 0,
        },
        herkunft: "nutzer",
      }),
    ).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringContaining("mehr als einem Jahr") },
    });
    const kapStatus = await call("get_year_status", { jahr });
    expect(kapStatus).toMatchObject({
      structuredContent: {
        summary: { kap: { eintraege: 1, ertraegeCent: 120_000 } },
        vorschau: { kap: { ertraegeCent: 120_000, steuerabzugCent: 5_275 }, so: { eintraege: 0 } },
        serverMeldungen: {
          fehler: [{ code: "kap-antrag", ref: { angabe: "kap" } }],
          hinweise: [{ code: "profile", ref: { profile: "profile" } }],
        },
      },
    });
    expect(JSON.stringify(kapStatus)).not.toMatch(/kap-kist-antrag|kist_kap|Kirchensteuer/);
    expect(
      await call("update_year_angaben", { jahr, beruf: "Softwareentwickler", kap: { guenstiger: true } }),
    ).toMatchObject({
      structuredContent: {
        jahr,
        angaben: {
          beruf: "Softwareentwickler",
          ergaenzend: "vertieft",
          kap: { guenstiger: true, ueberpruefung: false },
        },
        serverMeldungen: { fehler: [] },
      },
    });
    expect((await getTaxYear(owner.id, jahr)).angaben.ergaenzend_text).toBe(rawEricText);
    expect(await call("delete_entry", { jahr, id: certificate.structuredContent.id })).toMatchObject({
      structuredContent: { deleted: true },
    });

    saveProfile(owner.id, {
      ...profile,
      bufa: "9101",
      stnr13: "9101047392816",
      person: { ...profile.person, geburtsdatum: "2026-01-01" },
    });
    const validation = await getValidation(owner.id, jahr);
    expect(validation.serverMeldungen.hinweise).toContainEqual(
      expect.objectContaining({ code: "bufa-plz-bundesland" }),
    );
    const profileRedacted = await call("get_year_status", { jahr });
    const generic = { code: "profile", ref: { profile: "profile" } };
    expect(profileRedacted).toMatchObject({
      structuredContent: {
        serverMeldungen: {
          fehler: [generic],
          hinweise: expect.arrayContaining([expect.objectContaining(generic)]),
        },
      },
    });
    for (const value of ["geburtsdatum", "Geburtsdatum", "bufa-plz-bundesland", "Bundesländern"]) {
      expect(JSON.stringify(profileRedacted)).not.toContain(value);
    }
    saveProfile(owner.id, profile);

    acknowledgeEricNotice(owner.id);
    database.$client.run("delete from eric_notice_acknowledgements where user_id = ?", [other.id]);
    expect(await call("validate_year", { jahr }, otherTokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 403, message: expect.stringContaining("ELSTER-Datenschutzhinweise") },
    });
    acknowledgeEricNotice(other.id);
    expect(await call("validate_year", { jahr }, otherTokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: "Vervollständige zuerst dein Steuerprofil." },
    });
    setEricFetcher(async () =>
      Response.json({
        code: 610001002,
        fehler: ["StNr", "E0201101"].map((feldkennung) => ({ art: "fehler", feldkennung, text: rawEricText })),
        hinweise: [],
      }),
    );
    const failedValidation = {
      status: "entwurf",
      submission: {
        meldungen: [
          { art: "fehler", text: expect.stringContaining("Steuerprofil in der Web-App") },
          { art: "fehler", feldkennung: "E0201101" },
        ],
      },
    };
    expect(await call("validate_year", { jahr })).toMatchObject({
      structuredContent: { ...failedValidation, valid: false },
    });
    const writeOnlyValidation = await call("validate_year", { jahr }, writeOnly);
    expect(writeOnlyValidation).toHaveProperty("structuredContent", { jahr, valid: false, stale: false });
    expect(await call("get_year_status", { jahr })).toMatchObject({ structuredContent: failedValidation });
    setEricFetcher(async () => Response.json({ message: rawEricText }, { status: 503 }));
    expect(await call("validate_year", { jahr })).toMatchObject({ isError: true, structuredContent: { status: 502 } });
    setEricFetcher(async () => Response.json({ code: 0, fehler: [], hinweise: [] }));
    expect(await call("validate_year", { jahr })).toMatchObject({
      structuredContent: { valid: true, status: "geprueft" },
    });

    expect(await call("delete_entry", { jahr, id })).toMatchObject({ structuredContent: { deleted: true } });
    expect(await call("delete_entry", { jahr, id })).toMatchObject({
      isError: true,
      structuredContent: { status: 404 },
    });
    expect(await call("list_entries", { jahr })).toMatchObject({ structuredContent: { entries: [] } });

    const tools: unknown[] = result.tools;
    const toolNames = tools.map((tool) => {
      if (!tool || typeof tool !== "object" || !("name" in tool) || typeof tool.name !== "string") {
        throw new Error("Missing tool name");
      }
      return tool.name;
    });
    expect(called).toEqual(new Set(toolNames));
    const uploadForm = new FormData();
    uploadForm.set("file", new File(["%PDF-1.7\n%%EOF"], "test.pdf", { type: "application/pdf" }));
    uploadForm.set("klasse", "B");
    const webOnlyRequests: Array<[string, RequestInit]> = [
      ["/api/v1/profile", { method: "GET", headers: { authorization: `Bearer ${tokens.access_token}` } }],
      [
        "/api/v1/profile",
        {
          method: "PUT",
          headers: { authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" },
          body: JSON.stringify(profile),
        },
      ],
      [
        `/api/v1/years/${jahr}/preview.pdf`,
        { method: "GET", headers: { authorization: `Bearer ${tokens.access_token}` } },
      ],
      ["/api/v1/documents", { method: "GET", headers: { authorization: `Bearer ${tokens.access_token}` } }],
      [
        "/api/v1/documents",
        { method: "POST", headers: { authorization: `Bearer ${tokens.access_token}` }, body: uploadForm },
      ],
      [
        `/api/v1/documents/${classBDocId}/content`,
        { method: "GET", headers: { authorization: `Bearer ${tokens.access_token}` } },
      ],
      [
        `/api/v1/documents/${classBDocId}`,
        { method: "DELETE", headers: { authorization: `Bearer ${tokens.access_token}` } },
      ],
    ];
    const responses = await Promise.all(webOnlyRequests.map(([path, init]) => request(path, init)));
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401, 401]);
    expect(providerCalls).toBe(0);
  } finally {
    setAddressFetcher(fetch);
    setEricFetcher(fetch);
    database.$client.run("delete from certificates where id = ?", [certificateFixture.id]);
    database.$client.run(
      "delete from submissions where tax_year_id in (select id from tax_years where user_id = ? and jahr in (?, 2022))",
      [owner.id, jahr],
    );
    database.$client.run("delete from tax_years where user_id = ? and jahr in (?, 2022, 2024)", [owner.id, jahr]);
    database.$client.run("delete from documents where id in (?, ?, ?)", [classBDocId, classCDocId, classCIbanDocId]);
    database.$client.run("delete from profiles where user_id = ?", [owner.id]);
  }
});

test("redacts all address text fields without stripping house numbers or suffixes from titles", () => {
  const draft = {
    person: {},
    adressen: [
      { id: "home", strasse: "Marktstraße", hausnr: "5", plz: "47051", ort: "Duisburg" },
      { id: "undated", strasse: "Rue de Test", hausnr: "8", ort: "Duisburg", plz_ausland: "BE-1000", staat: "Belgien" },
      { id: "short", bis: "2022-12-31", strasse: "Dorfweg", hausnr: "2", plz: "79280", ort: "Au" },
      {
        id: "old",
        bis: "2023-06-30",
        strasse: "Altweg",
        hausnr: "12",
        hausnr_zusatz: "a",
        plz: "46535",
        ort: "Dinslaken",
      },
    ],
    bank: { keine: true },
    religion: [],
    staetten: [
      { id: "work", label: "Nordbau Altweg", strasse: "Werkweg 1", plz: "46535", ort: "Dinslaken", von: "2023-01-01" },
    ],
  } satisfies ProfileDraft;
  expect(redactPrivateLabels("Altweg 12a / Marktstraße 5", draft)).toBe("[geschwärzt] / [geschwärzt]");
  expect(redactPrivateLabels("Nordbau Altweg 12a", draft)).toBe("[geschwärzt]");
  expect(redactPrivateLabels("Rue de Test 8 BE-1000 Belgien", draft)).toBe("[geschwärzt] [geschwärzt] [geschwärzt]");
  expect(redactPrivateLabels("USB-A Kabel 12 Altweg", draft)).toBe("USB-A Kabel 12 [geschwärzt]");
  expect(redactPrivateLabels("Fahrt nach Au (Ausgaben 2025)", draft)).toBe("Fahrt nach [geschwärzt] (Ausgaben 2025)");
  expect(redactPrivateLabels("Fahrt 46535 Dinslaken", draft)).toBe("Fahrt [geschwärzt] [geschwärzt]");
});
