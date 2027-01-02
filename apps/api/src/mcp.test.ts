import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { createCimdClientDiscovery } from "@better-auth/cimd";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import {
  CLIENT_CAPABILITIES_META_KEY,
  LATEST_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import {
  UNCONFIRMED_ERIC_CODE,
  USER_CONFIRMED_ERIC_CODE,
  USER_NOT_RECEIVED_ERIC_CODE,
} from "@tax-tracker/shared/contracts/certificate";
import { savedEntry, yearCard } from "@tax-tracker/shared/contracts/cards";
import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import type { Profile, ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { defaultAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { seal } from "@tax-tracker/shared/crypto";
import {
  authAccessMode,
  certificates,
  documents,
  jwks,
  oauthConsent,
  passkey,
  profiles,
  submissions,
  user as users,
} from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import {
  authorizationEndpoint,
  authorizationQuery,
  captureLogs,
  createSession,
  exchangeCode,
  logOutput,
  registerMcpClient,
  request,
  responseString,
  tokenEndpoint,
  useTestDatabase,
} from "./test-support";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { database, setAuthAccessMode } from "./db";
import { entryUpdate } from "./cards/changes";
import { setLogLevel } from "./logger";
import { redactServerMeldungen } from "./mcp";
import { REFERENCE_TOPICS } from "./mcp-reference";
import { setAddressFetcher } from "./services/addresses";
import { importEdaten } from "./services/edaten";
import { acknowledgeEricNotice } from "./services/eric-notice";
import { setEricFetcher } from "./services/eric";
import { createEntry, listEntries } from "./services/entries";
import { saveProfile } from "./services/profile";
import { createRedactor } from "./services/redaction";
import { getValidation, profileRedactionValues } from "./services/tax-validation";
import { getTaxYear, submittingTaxYears, upsertTaxYear } from "./services/tax-years";

useTestDatabase();

const { DATA_KEY, WEB_ORIGIN } = parseEnv(process.env);
const redirectUri = "https://mcp-client.example/callback";
const clientId = "integration-mcp-client";
const otherClientId = "other-mcp-client";
const refreshLifetimeMs = 30 * 86_400_000;
const offlineScopes = [mcpStatusScope, mcpTaxReadScope, "offline_access"];
const writeScopes = [mcpStatusScope, mcpTaxWriteScope];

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
  const { user, cookie } = await createSession(email, "MCP test");
  const authorizeQuery = authorizationQuery(id, callbackUri, scopes);
  authorizeQuery.set("prompt", "consent");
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
  const callback = new URL(responseString(await consent.json(), "url"));
  const exchange = await exchangeCode(id, callbackUri, callback);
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
  for (const id of [clientId, otherClientId]) {
    registerMcpClient(id, redirectUri, {
      grantTypes: ["authorization_code", "refresh_token"],
      scopes: [mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope, "offline_access"],
      name: "Integration Client",
    });
  }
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
    registerMcpClient(id, nativeCallback, { scopes: [mcpStatusScope, mcpTaxReadScope], name: "Integration Client" });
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

  test.each([undefined, "allowlist", "oidc"] as const)(
    "requires a new login and consent when changing access mode from %s",
    async (previous) => {
      if (previous) database.insert(authAccessMode).values({ mode: previous }).run();
      const {
        cookie,
        tokens,
        user: owner,
      } = await authorizeClient("mcp@tax-tracker.local", [mcpStatusScope, "offline_access"]);
      database
        .insert(passkey)
        .values({
          id: "key",
          userId: owner.id,
          credentialID: "credential",
          publicKey: "fixture",
          counter: 0,
          deviceType: "singleDevice",
          backedUp: false,
        })
        .run();
      database
        .insert(profiles)
        .values({ userId: owner.id, dataEnc: Buffer.from("fixture") })
        .run();
      const web = () => request("/api/v1/me", { headers: { cookie } });

      if (previous) setAuthAccessMode(previous);
      expect((await web()).status).toBe(200);
      expect((await postMcp("tools/list", {}, tokens.access_token)).status).toBe(200);
      expect(database.select({ id: jwks.id }).from(jwks).get()).toBeDefined();
      expect(database.select().from(oauthConsent).get()).toBeDefined();

      setAuthAccessMode(previous === "oidc" ? "allowlist" : "oidc");
      expect((await web()).status).toBe(401);
      expect(database.select({ id: jwks.id }).from(jwks).get()).toBeUndefined();
      await expectRefreshError(await requestRefresh(tokens.refresh_token), "invalid_grant");
      expect(database.select().from(oauthConsent).get()).toBeUndefined();
      expect(database.select().from(users).get()?.id).toBe(owner.id);
      expect(database.select().from(passkey).get()?.userId).toBe(owner.id);
      expect(database.select().from(profiles).get()?.userId).toBe(owner.id);
    },
  );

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
    const deniedReads = await Promise.all(
      ["get_antraege", "get_bescheinigungen"].map((name) =>
        postMcp("tools/call", { name, arguments: { jahr: 2025 } }, tokens.access_token),
      ),
    );
    for (const denied of deniedReads) {
      expect(denied.status).toBe(403);
      expect(denied.headers.get("www-authenticate")).toContain(mcpTaxReadScope);
    }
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
    expect(JSON.stringify(readCatalog)).not.toContain("create_document_upload");
    expect(
      await rpcResult(
        await postMcp("tools/call", { name: "list_documents", arguments: {} }, readOnlyTokens.access_token),
      ),
    ).toMatchObject({ result: { _meta: { canWrite: false } } });
    const deniedWrites = await Promise.all(
      [
        "create_document_upload",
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
    expect(initialized).toHaveProperty("result.instructions", expect.stringMatching(/hochladen.*list_documents/i));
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
        resourceTemplates: expect.arrayContaining([
          expect.objectContaining({ uriTemplate: "tax-tracker://reference/{topic}" }),
          expect.objectContaining({ uriTemplate: "ui://tax-tracker/{hash}.html" }),
        ]),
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

    const check = await rpcResult(
      await postMcp("prompts/get", { name: "jahr_pruefen", arguments: { jahr: "2025" } }, tokens.access_token),
    );
    const prompt = JSON.stringify(check);
    expect(prompt).toMatch(/Jahreskarte.*get_year_status.*Entwurf speichern.*nicht erneut/i);
    expect(prompt).toMatch(/jahrescheck\.offen.*einzeln.*frage nach dem Beruf.*yearUrl.*übersprungene/i);
    expect(prompt).toMatch(/kap\.ueberpruefung.*öffne.*get_antraege.*Bestätigung im Chat.*update_year_angaben/i);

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

function resultField(response: unknown, key: string): string {
  if (!response || typeof response !== "object" || !("structuredContent" in response)) {
    throw new Error("Missing tool result");
  }
  return responseString(response.structuredContent, key);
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
    text: expect.stringMatching(/get_profile_status.*profileUrl/),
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
    upsertTaxYear(user.id, jahr, { ...defaultAngaben, beruf: "Entwicklung", antraege: { kist_kap: true } });
    expect((await getValidation(user.id, jahr)).serverMeldungen).toMatchObject({
      fehler: [{ code: "geburtsdatum-zukunft" }],
      hinweise: [{ code: "adresse-ausland" }, { code: "kap-kist-antrag-ohne-pflicht" }],
    });
    const response = await postMcp("tools/call", { name: "get_year_status", arguments: { jahr } }, tokens.access_token);
    const generic = [{ code: "profile", ref: { profile: "profile" } }];
    const result = await rpcResult(response);
    expect(result).toMatchObject({
      result: {
        structuredContent: {
          serverMeldungen: { fehler: generic, hinweise: generic },
          summary: { veranlagung: { art: "antrag", frist: "2029-12-31" } },
        },
      },
    });
    expect(JSON.stringify(result)).not.toMatch(/kirchensteuer|Religionsangaben|kist-kap/i);
  } finally {
    database.$client.run("delete from tax_years where user_id = ? and jahr = ?", [user.id, jahr]);
    database.$client.run("delete from profiles where user_id = ?", [user.id]);
  }
});

const taxScopes = [mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope];

let catalogNames: Set<string> | undefined;
let called: Set<string> | undefined;

function checkGuidance(text: string, names: Set<string>, fields: object = {}) {
  const sentences = text.split(/(?<=[.!?])\s+|\n/);
  for (const [index, sentence] of sentences.entries()) {
    if (!/web-?app|geschützte[nr]? Seite/i.test(sentence)) continue;
    const nearby = sentences.slice(Math.max(0, index - 1), index + 2).join(" ");
    const words = nearby.replaceAll(/https?:\/\/\S+/g, "").split(/\W+/);
    if (words.some((word) => names.has(word))) continue;
    const linked = Object.entries(fields).some(([key, value]) => {
      if (
        !/^(url|setupUrl|profileUrl|certificateUrl|documentsUrl|yearUrl|declarationUrl)$/.test(key) ||
        typeof value !== "string"
      )
        return false;
      const link = URL.parse(value);
      return (
        link?.protocol === "https:" &&
        link.origin === new URL(WEB_ORIGIN).origin &&
        (words.includes(key) || nearby.includes(link.href))
      );
    });
    if (!linked) throw new Error(`Missing MCP destination: ${sentence}`);
  }
}

function checkTexts(value: unknown, names: Set<string>, fields?: object) {
  if (typeof value === "string") checkGuidance(value, names, fields);
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "_meta" || (typeof child === "string" && (key === "filename" || key === "titel"))) continue;
    checkTexts(child, names, fields);
  }
}

test("isolates account data and keeps Class B plaintext out of every MCP tool response", async () => {
  const { tokens } = await authorizeClient("mcp@tax-tracker.local", taxScopes);
  const catalog = await rpcResult(await postMcp("tools/list", {}, tokens.access_token));
  if (!catalog || typeof catalog !== "object" || !("result" in catalog)) throw new Error("Missing tool catalog");
  const { result } = catalog;
  if (!result || typeof result !== "object" || !("tools" in result) || !Array.isArray(result.tools)) {
    throw new Error("Missing tools");
  }

  const tools: unknown[] = result.tools;
  catalogNames = new Set(tools.map((tool) => responseString(tool, "name")));
  const names = catalogNames;
  const deadEnd = "Ergänze das in der Web-App.";
  expect(() => checkGuidance(deadEnd, names)).toThrow("Missing MCP destination");
  expect(() => checkTexts({ properties: { titel: { description: deadEnd } } }, names)).toThrow(
    "Missing MCP destination",
  );
  expect(() =>
    checkGuidance("Webapp öffnen. Nutze unknown_tool oder profileUrl.", names, {
      profileUrl: "https://example.invalid",
    }),
  ).toThrow("Missing MCP destination");
  expect(() =>
    checkTexts(
      { message: "Öffne die geschützte Seite.", filename: "get_profile_status", _meta: { url: WEB_ORIGIN } },
      names,
    ),
  ).toThrow("Missing MCP destination");
  expect(() => checkGuidance(`${deadEnd} https://example.invalid/get_profile_status`, names)).toThrow(
    "Missing MCP destination",
  );
  checkGuidance(`${deadEnd} Rufe get_profile_status auf.`, names);
  checkTexts(tools, names);
  const read = async (method: string, params: object) => {
    const response = await rpcResult(await postMcp(method, params, tokens.access_token));
    if (!response || typeof response !== "object" || !("result" in response)) throw new Error(method);
    checkTexts(response.result, names);
    return response.result;
  };
  const init = await read("initialize", {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  const firstLine = responseString(init, "instructions").split("\n")[0]!.slice(0, 247);
  expect(firstLine).toContain("get_profile_status");
  expect(firstLine).toContain("Nie Browser steuern");
  await Promise.all([
    ...["eintrag_erfassen", "kalender_einrichten", "jahr_pruefen"].map((name) =>
      read("prompts/get", { name, arguments: { jahr: "2026" } }),
    ),
    read("resources/read", { uri: "tax-tracker://guide" }),
    ...REFERENCE_TOPICS.map((topic) => read("resources/read", { uri: `tax-tracker://reference/${topic}` })),
  ]);
  for (const tool of result.tools) {
    if (tool.name === "get_profile_status") {
      for (const word of ["Einrichtung", "ändern", "Zertifikat", "Datenschutz", "Link", "Nutzer", "Browser"]) {
        expect(`${tool.title} ${tool.description}`).toContain(word);
      }
    }
    if (tool.inputSchema.properties?.staette_id)
      expect(tool.inputSchema.properties.staette_id.description).toContain("get_profile_status");
  }
  const cardTools = result.tools.filter((tool) => tool["_meta"]?.ui?.resourceUri);
  expect(cardTools.map((tool) => tool.name).toSorted()).toEqual([
    "add_entry",
    "get_antraege",
    "get_bescheinigungen",
    "get_kalender",
    "get_profile_status",
    "get_year_status",
    "list_documents",
    "update_entry",
  ]);
  expect(result.tools.find((tool) => tool.name === "create_document_upload")).toMatchObject({
    _meta: { ui: { visibility: ["app"] } },
  });
  for (const tool of cardTools) expect(tool.description).toMatch(/karte/i);
  const uri = cardTools[0]["_meta"].ui.resourceUri;
  expect(uri).toMatch(/^ui:\/\/tax-tracker\/[a-f0-9]+\.html$/);
  for (const tool of cardTools) expect(tool["_meta"].ui.resourceUri).toBe(uri);
  const resource = await rpcResult(await postMcp("resources/read", { uri }, tokens.access_token));
  expect(resource).toMatchObject({
    result: {
      contents: [
        {
          uri,
          mimeType: "text/html;profile=mcp-app",
          text: expect.stringContaining(`connect-src ${new URL(WEB_ORIGIN).origin}/api/v1/documents/upload;`),
          _meta: { ui: { csp: { connectDomains: [new URL(WEB_ORIGIN).origin], resourceDomains: [] } } },
        },
      ],
    },
  });
  const oldUri = "ui://tax-tracker/deadbeef.html";
  const old = await rpcResult(await postMcp("resources/read", { uri: oldUri }, tokens.access_token));
  expect(old).toEqual(JSON.parse(JSON.stringify(resource).replace(uri, oldUri)));
  const catalogWithoutHash = JSON.parse(JSON.stringify(tools).replaceAll(uri, "ui://tax-tracker/HASH.html"));
  expect(catalogWithoutHash).toMatchSnapshot("full-scope MCP tool catalog");

  const catalogJson = JSON.stringify(tools);
  expect(catalogJson).not.toContain("9007199254740991");
  expect(catalogJson).not.toContain("\\x20-\\x7E");
  const addEntryTool = tools.find(
    (tool: unknown): tool is { name: string; description: string; inputSchema: { properties: { payload: object } } } =>
      Boolean(tool && typeof tool === "object" && "name" in tool && tool.name === "add_entry"),
  );
  expect(addEntryTool?.description).not.toContain("Anlage KAP:");
  expect(addEntryTool?.inputSchema.properties.payload).not.toHaveProperty("anyOf");
  const updateEntryTool = tools.find(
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
});

afterAll(function checkToolCoverage() {
  // WHY: a name filter can select just the catalog or one tool scenario.
  if (catalogNames && called) expect(called).toEqual(catalogNames);
});

describe("MCP tools", () => {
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

  const fingerprint = "v1:" + "f".repeat(64);
  const classBDocId = crypto.randomUUID();
  const classCDocId = crypto.randomUUID();
  const classCIbanDocId = crypto.randomUUID();

  let owner: Awaited<ReturnType<typeof authorizeClient>>;
  let other: typeof owner;
  let writeOnly: string;
  let providerCalls = 0;
  let logs: ReturnType<typeof captureLogs>;

  beforeAll(async () => {
    called = new Set<string>();
    owner = await authorizeClient("mcp@tax-tracker.local", taxScopes);
    other = await authorizeClient("alice@tax-tracker.local", taxScopes);
    writeOnly = (await authorizeClient("mcp@tax-tracker.local", writeScopes)).tokens.access_token;
    if (!DATA_KEY) throw new Error("Missing data key");
    const stored = {
      ...profile,
      commute_distances: [{ wohnort_id: "home", staette_id: profile.staetten[0]!.id, km: 87654321, fingerprint }],
    };
    const encrypted = seal(JSON.stringify(stored), DATA_KEY, `profiles:${owner.user.id}`);
    database.$client.run("insert into profiles (user_id,data_enc) values (?,?)", [owner.user.id, encrypted]);
    database
      .insert(documents)
      .values([
        {
          id: classBDocId,
          userId: owner.user.id,
          storageKey: `${owner.user.id}/${classBDocId}.enc`,
          sha256: "a".repeat(64),
          mime: "application/pdf",
          size: 1024,
          filename: `Lohnsteuerbescheinigung_2023_${profile.person.name}_${profile.stnr13}.pdf`,
          klasse: "B",
          via: "web",
        },
        {
          id: classCDocId,
          userId: owner.user.id,
          storageKey: `${owner.user.id}/${classCDocId}.enc`,
          sha256: "b".repeat(64),
          mime: "application/pdf",
          size: 512,
          filename: `Rechnung_${profile.person.name}_${profile.staetten[0]!.label}_VW2023_Altweg_Monitor.pdf`,
          klasse: "C",
          via: "web",
        },
        {
          id: classCIbanDocId,
          userId: owner.user.id,
          storageKey: `${owner.user.id}/${classCIbanDocId}.enc`,
          sha256: "c".repeat(64),
          mime: "application/pdf",
          size: 256,
          filename: "Kontoauszug_DE71_2105_0170_0013_7849_26.pdf",
          klasse: "C",
          via: "web",
        },
      ])
      .run();
    database
      .insert(certificates)
      .values({
        userId: owner.user.id,
        label: certificateLabel,
        test: false,
        validUntil: "20990101000000Z",
        pfxEnc: encryptedPfx,
      })
      .run();
  });

  beforeEach(() => {
    logs = captureLogs();
    providerCalls = 0;
    setAddressFetcher(async () => {
      providerCalls++;
      return Response.error();
    });
  });

  afterEach(() => {
    setAddressFetcher(fetch);
    setEricFetcher(fetch);
    const output = logOutput(logs);
    for (const log of logs) log.mockRestore();
    expectPrivateValuesHidden(output);
    expect(providerCalls).toBe(0);
  });

  function expectPrivateValuesHidden(body: string) {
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
  }

  async function call(name: string, args: object = {}, token = owner.tokens.access_token) {
    const response = await postMcp("tools/call", { name, arguments: args }, token);
    const body = await response.clone().text();
    expectPrivateValuesHidden(body);
    const rpc = await rpcResult(response);
    if (!rpc || typeof rpc !== "object" || !("result" in rpc)) throw new Error(`Missing result for ${name}`);
    if (token === owner.tokens.access_token) called!.add(name);
    const result = CallToolResultSchema.parse(rpc.result);
    const fields = result.structuredContent;
    const names = token === writeOnly ? undefined : catalogNames;
    if (names && !fields) checkTexts(result.content, names);
    if (fields && typeof fields === "object") {
      expect(result.content).toEqual([
        { type: "text", text: result.isError ? responseString(fields, "message") : JSON.stringify(fields) },
      ]);
      if (names) checkTexts(fields, names, fields);
    }
    if (name === "get_profile_status" && !result.isError) {
      expect(fields).toMatchObject({
        profileUrl: new URL("/app/profil", WEB_ORIGIN).href,
        certificateUrl: new URL("/app/zertifikate", WEB_ORIGIN).href,
        hinweis: expect.stringMatching(/filled.*keine Pflichtfelder.*hasCertificate.*Grund/),
      });
    }
    if (name === "get_year_status" && "jahr" in args && !result.isError) {
      expect(fields).toMatchObject({
        yearUrl: new URL(`/app?jahr=${args.jahr}`, WEB_ORIGIN).href,
        declarationUrl: new URL(`/app/erklaerung?jahr=${args.jahr}`, WEB_ORIGIN).href,
      });
    }
    return result;
  }

  function createWorkplaceEntry() {
    return createEntry(owner.user.id, 2024, {
      kind: entry.kind,
      payload: entry.payload,
      herkunft: entry.herkunft,
      via: "web",
      datum: "2024-05-03",
      titel: `Parkplatz ${profile.staetten[0]!.label} und vw2024`,
      documentId: classCDocId,
    });
  }

  async function addMonitor() {
    const created = await call("add_entry", { ...entry, document_id: classCDocId });
    return { created, id: resultField(created, "id"), updatedAt: resultField(created, "updatedAt") };
  }

  async function prepareYear() {
    const { id } = await addMonitor();
    const priorDesk = await call("add_entry", {
      jahr: 2022,
      kind: "n.arbeitsmittel",
      titel: `Schreibtisch ${profile.staetten[0]!.label} Altweg`,
      datum: "2022-01-10",
      payload: { betrag_cent: 120_000, ust_pct: 19, beruflicher_anteil_pct: 100, nutzungsdauer_jahre: 3 },
      herkunft: "beleg",
    });
    const priorDeskId = resultField(priorDesk, "id");
    expect(priorDesk).toMatchObject({ structuredContent: { titel: "Schreibtisch [geschwärzt] [geschwärzt]" } });
    expect(listEntries(owner.user.id, 2022)[0]?.titel).toBe(`Schreibtisch ${profile.staetten[0]!.label} Altweg`);
    upsertTaxYear(owner.user.id, jahr, {
      ...defaultAngaben,
      beruf: "Entwicklung",
      ergaenzend: "vertieft",
      ergaenzend_text: rawEricText,
    });
    return { id, priorDeskId };
  }

  test("returns system status and schemas for every entry kind", async () => {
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
      if (kind === "lstb")
        expect(schemaResult.structuredContent).toHaveProperty(
          "rueckfragen",
          expect.arrayContaining([expect.stringMatching(/Kirchensteuer.*Bescheid.*erstattet/)]),
        );
      if (kind === "n.wege") expect(schemaJson).toContain("Wohnort-ID der Strecke aus get_kalender.strecken.");
      expect(schemaJson).not.toContain("9007199254740991");
      expect(schemaJson).not.toContain("\\x20-\\x7E");
    }
    expect(await call("get_entry_schema", { kind: "lstb", jahr: 2027 })).toMatchObject({ isError: true });
    expect(await call("get_entry_schema", { kind: "n.arbeitsmittel", jahr })).toMatchObject({
      structuredContent: {
        payloadSchema: {
          properties: {
            beruflicher_anteil_pct: { type: "integer", minimum: 1, maximum: 100 },
            nutzungsdauer_jahre: { description: expect.stringContaining("netto") },
          },
        },
        normen: expect.arrayContaining([expect.objectContaining({ norm: expect.stringContaining("22.02.2022") })]),
      },
    });
  });

  test("keeps the single-use address out of model content and logs", async () => {
    const result = await call("create_document_upload");
    const url = new URL(responseString(result["_meta"], "uploadUrl"));
    expect(url.origin).toBe(new URL(WEB_ORIGIN).origin);
    expect(url.pathname).toBe("/api/v1/documents/upload");
    expect(url.search).toBe("");
    expect(url.hash).toMatch(/^#[A-Za-z0-9_-]{43}$/);
    expect(result.content).toEqual([]);
    expect(result.structuredContent).toBeUndefined();
    expect(logOutput(logs)).not.toContain(url.hash.slice(1));
    expect(await call("create_document_upload", {}, writeOnly)).toHaveProperty("_meta.uploadUrl");
  });

  test("redacts filenames and isolates documents by account", async () => {
    const docsResult = await call("list_documents");
    const year = await call("list_documents", { jahr: 2024 });
    if (!docsResult.structuredContent || typeof docsResult.structuredContent !== "object")
      throw new Error("Missing documents");
    expect(year.structuredContent).toEqual({
      ...docsResult.structuredContent,
      documentsUrl: new URL("/app/belege?jahr=2024", WEB_ORIGIN).href,
    });
    expect(docsResult.structuredContent).toMatchObject({
      documentsUrl: new URL("/app/belege?jahr=2025", WEB_ORIGIN).href,
      hinweis: expect.stringMatching(/Lohnsteuerbescheinigung.*Bescheid.*zuerst „Vertraulich \(B\)“.*dann die Datei/),
    });
    expect(year["_meta"]).toMatchObject({
      jahr: 2024,
      canWrite: true,
      url: new URL("/app/belege?jahr=2024", WEB_ORIGIN).href,
    });
    expect(docsResult["_meta"]).toHaveProperty("jahr", 2025);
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
            filename: "Kontoauszug_[geschwärzt].pdf",
            klasse: "C",
          }),
        ]),
      },
    });
    const docsJson = JSON.stringify(docsResult);
    expect(docsJson).not.toContain("sha256");
    expect(docsJson).not.toContain("Lohnsteuerbescheinigung_");
    expect(await call("list_documents", {}, other.tokens.access_token)).toMatchObject({
      structuredContent: { documents: [] },
    });
  });

  test("reports profile completeness and anonymous residences and workplaces", async () => {
    const secrets = profileRedactionValues(profile);
    expect(secrets).toEqual(expect.arrayContaining(homeSecrets));
    expect(secrets).not.toContain(currentId);
    expect(secrets).not.toContain(homeId);
    expect(secrets).not.toContain(lastDay);
    expect(await call("validate_year", { jahr }, writeOnly)).toMatchObject({
      isError: true,
      structuredContent: { status: 403, message: expect.stringMatching(/^Bestätige die ELSTER-Datenschutzhinweise/) },
    });
    expect(await call("get_profile_status")).toMatchObject({
      structuredContent: {
        profileComplete: true,
        hasCertificate: true,
        ericNoticeAcknowledged: false,
        setupUrl: new URL("/einrichtung", WEB_ORIGIN).href,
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
  });

  test("makes absent, test and expired certificates indistinguishable across the whole result", async () => {
    const status = () => call("get_profile_status", {}, other.tokens.access_token);
    const missing = await status();
    expect(missing.structuredContent).toMatchObject({ profileComplete: false, hasCertificate: false });
    const fixture = { userId: other.user.id, label: certificateLabel, pfxEnc: encryptedPfx };
    database
      .insert(certificates)
      .values({ ...fixture, test: true, validUntil: "20990101000000Z" })
      .run();
    expect(await status()).toEqual(missing);
    database
      .insert(certificates)
      .values({ ...fixture, test: false, validUntil: "20010101000000Z" })
      .run();
    expect(await status()).toEqual(missing);
    saveProfile(other.user.id, profile);
    acknowledgeEricNotice(other.user.id);
    expect((await status()).structuredContent).toMatchObject({
      profileComplete: true,
      hasCertificate: false,
      setupUrl: new URL("/einrichtung", WEB_ORIGIN).href,
    });
    expect(JSON.stringify(await call("get_profile_status"))).not.toMatch(/2099|validUntil|certificateCount|"test"/i);
  });

  test("can reopen a saved year card without a checklist", async () => {
    const result = await call("get_year_status", { jahr: 2024 }, other.tokens.access_token);
    const { jahrescheck, ...saved } = yearCard.parse(result.structuredContent);
    expect(jahrescheck?.offen).toContain("beruf");
    expect(yearCard.parse(saved)).toEqual(saved);
  });

  test("counts all five sections and keeps unanswered fields open across MCP updates", async () => {
    const args = { jahr: 2024 } as const;
    const token = other.tokens.access_token;
    const update = (patch: object) => call("update_year_angaben", { ...args, ...patch }, token);
    expect(await update({ beruf: "IT" })).toMatchObject({
      structuredContent: {
        jahrescheck: { offen: ["kap", "elstam_freibetrag", "verlust.vortrag_festgestellt", "antraege"] },
      },
    });
    const before = await getValidation(other.user.id, args.jahr);
    await update({ kap: { guenstiger: false }, antraege: { spar_zulage: false } });
    expect(await call("get_year_status", args, token)).toMatchObject({
      structuredContent: {
        jahrescheck: {
          abschnitte: { kap: { beantwortet: 1, gesamt: 3 }, antraege: { beantwortet: 1, gesamt: 2 } },
        },
      },
    });
    await update({
      kap: { ueberpruefung: false, sparer_pb_nicht_erklaert_cent: null },
      elstam_freibetrag: false,
      verlust: {
        vortrag_festgestellt: false,
        verzicht_ruecktrag_gesamt: false,
        verzicht_ruecktrag_so22: false,
        verzicht_ruecktrag_so23: false,
      },
      antraege: { verlustfeststellung: false, kist_kap: false },
    });
    expect(await call("get_year_status", args, token)).toMatchObject({
      structuredContent: { jahrescheck: { offen: [] } },
    });
    expect((await getValidation(other.user.id, args.jahr)).eingabenSha256).toBe(before.eingabenSha256);
    expect(await update({ kap: { guenstiger: true } })).toMatchObject({
      structuredContent: {
        jahrescheck: { offen: ["kap"] },
        serverMeldungen: { fehler: [], hinweise: [{ code: "kap-guenstiger-ohne-eintraege" }] },
      },
    });
    await update({ kap: { guenstiger: false } });
    expect(await update({ verlust: { vortrag_festgestellt: null } })).toMatchObject({
      structuredContent: { jahrescheck: { offen: ["verlust.vortrag_festgestellt"] } },
    });
    await update({ antraege: { spar_zulage: true } });
    expect((await getValidation(other.user.id, args.jahr)).eingabenSha256).not.toBe(before.eingabenSha256);
  });

  test("withdraws single answers and rejects empty, unknown or contradictory requests", async () => {
    const args = { jahr: 2024 } as const;
    const token = other.tokens.access_token;
    const update = (patch: object) => call("update_year_angaben", { ...args, ...patch }, token);
    const stored = async () => (await getTaxYear(other.user.id, args.jahr)).angaben;
    await update({
      beruf: "IT",
      kap: { guenstiger: true, ueberpruefung: false, sparer_pb_nicht_erklaert_cent: 0 },
      antraege: { kist_kap: false, spar_zulage: true },
    });
    const { eingabenSha256 } = await getValidation(other.user.id, args.jahr);
    expect(await update({ zuruecknehmen: ["kap.ueberpruefung", "antraege.kist_kap"] })).toMatchObject({
      structuredContent: {
        jahrescheck: { abschnitte: { kap: { beantwortet: 2, gesamt: 3 }, antraege: { beantwortet: 1, gesamt: 2 } } },
      },
    });
    expect(await stored()).toEqual({
      ...defaultAngaben,
      beruf: "IT",
      kap: { guenstiger: true, ueberpruefung: false, sparer_pb_nicht_erklaert_cent: 0 },
      antraege: { spar_zulage: true },
    });
    expect((await getValidation(other.user.id, args.jahr)).eingabenSha256).toBe(eingabenSha256);
    await update({ zuruecknehmen: ["kap.sparer_pb_nicht_erklaert_cent"] });
    const before = await stored();
    expect(before.kap).toEqual({ guenstiger: true, ueberpruefung: false });
    const conflicts = await Promise.all([
      update({ kap: { guenstiger: false }, zuruecknehmen: ["kap.guenstiger"] }),
      update({
        kap: { sparer_pb_nicht_erklaert_cent: null },
        zuruecknehmen: ["kap.sparer_pb_nicht_erklaert_cent"],
      }),
    ]);
    for (const result of conflicts) expect(result).toMatchObject({ isError: true, structuredContent: { status: 422 } });
    const invalid = await Promise.all(
      [[], ["beruf"], ["kap"], "kap.guenstiger"].map((zuruecknehmen) => update({ zuruecknehmen })),
    );
    for (const result of invalid) expect(result).toMatchObject({ isError: true });
    expect(await stored()).toEqual(before);
  });

  test("lists unanswered requests next to the unchanged request values", async () => {
    const args = { jahr: 2024 } as const;
    const token = other.tokens.access_token;
    const requests = () => call("get_antraege", args, token);
    const all = ["antraege.spar_zulage", "antraege.kist_kap", "kap.guenstiger", "antraege.verlustfeststellung"];
    upsertTaxYear(other.user.id, args.jahr, defaultAngaben);
    expect(await requests()).toHaveProperty("structuredContent.offen", all);
    await call("update_year_angaben", { ...args, kap: { guenstiger: false }, antraege: { spar_zulage: false } }, token);
    expect(await requests()).toMatchObject({
      structuredContent: {
        offen: ["antraege.kist_kap", "antraege.verlustfeststellung"],
        antraege: { spar_zulage: false, kist_kap: false, verlustfeststellung: false },
        kap: { guenstiger: false },
      },
    });
    await call("update_year_angaben", { ...args, zuruecknehmen: ["kap.guenstiger", "antraege.spar_zulage"] }, token);
    expect(await requests()).toHaveProperty("structuredContent.offen", all);
  });

  test("suggests the previous occupation without assuming a loss was assessed and preserves explicit answers", async () => {
    const token = other.tokens.access_token;
    const args = { jahr: 2024 } as const;
    const status = () => call("get_year_status", args, token);
    const update = (patch: object) => call("update_year_angaben", { ...args, ...patch }, token);
    upsertTaxYear(other.user.id, 2023, {
      ...defaultAngaben,
      beruf: "Entwicklung",
      antraege: { verlustfeststellung: true },
    });
    expect(await status()).toMatchObject({
      _meta: { canWrite: true },
      structuredContent: {
        angaben: defaultAngaben,
        jahrescheck: { beruf: "Entwicklung", offen: expect.arrayContaining(["beruf", "verlust.vortrag_festgestellt"]) },
      },
    });
    await update({ verlust: { vortrag_festgestellt: false }, elstam_freibetrag: false });
    const { eingabenSha256 } = await getValidation(other.user.id, args.jahr);
    expect(await update({ beruf: "IT" })).toMatchObject({
      structuredContent: {
        angaben: { confirmedNo: ["elstam_freibetrag", "verlust.vortrag_festgestellt"] },
        jahrescheck: { offen: ["kap", "verlust.vortrag_festgestellt", "antraege"] },
      },
    });
    expect(await status()).not.toHaveProperty("structuredContent.jahrescheck.beruf");
    await update({ beruf: defaultAngaben.beruf, verlust: { vortrag_festgestellt: null } });
    expect(await status()).toMatchObject({
      structuredContent: {
        angaben: { confirmedNo: ["elstam_freibetrag"] },
        jahrescheck: { offen: expect.arrayContaining(["beruf", "verlust.vortrag_festgestellt"]) },
      },
    });
    expect((await getValidation(other.user.id, args.jahr)).eingabenSha256).toBe(eingabenSha256);
    await update({ elstam_freibetrag: true });
    expect((await getTaxYear(other.user.id, args.jahr)).angaben.confirmedNo ?? []).toEqual([]);
    expect(await update({ beruf: "[geschwärzt]" })).toMatchObject({ isError: true });
  });

  test.each([false, true])(
    "only suggests the previous savings allowance until spar_zulage=%p is saved",
    async (spar_zulage) => {
      const args = { jahr: 2025 };
      const requests = () => call("get_antraege", args);
      const previous = upsertTaxYear(owner.user.id, 2024, { ...defaultAngaben, antraege: { spar_zulage: true } });
      expect(await requests()).not.toHaveProperty("structuredContent.sparzulageHinweis");
      const attempt = {
        taxYearId: previous.id,
        datenart: "ESt_2024",
        eingabenSha256: "test",
        ticket: "test",
        ericCode: 0,
        meldungen: [],
      };
      database
        .insert(submissions)
        .values({ ...attempt, mode: "sende_test" })
        .run();
      expect(await requests()).not.toHaveProperty("structuredContent.sparzulageHinweis");
      database
        .insert(submissions)
        .values({ ...attempt, mode: "sende", ericCode: USER_CONFIRMED_ERIC_CODE })
        .run();
      const hint = expect.stringContaining("vermögenswirksame Leistungen");
      expect(await requests()).toMatchObject({
        structuredContent: { sparzulageHinweis: hint, antraege: { spar_zulage: false } },
      });
      expect(await call("get_year_status", args)).toMatchObject({
        structuredContent: {
          jahrescheck: { sparzulageHinweis: hint, offen: expect.arrayContaining(["beruf", "antraege"]) },
        },
      });
      expect(await call("get_antraege", args, other.tokens.access_token)).not.toHaveProperty(
        "structuredContent.sparzulageHinweis",
      );
      const saved = await call("update_year_angaben", { ...args, antraege: { spar_zulage } });
      expect(saved).toHaveProperty("structuredContent.angaben.antraege.spar_zulage", spar_zulage);
      expect(saved).not.toHaveProperty("structuredContent.jahrescheck.sparzulageHinweis");
      expect(await requests()).not.toHaveProperty("structuredContent.sparzulageHinweis");
      await call("update_year_angaben", { ...args, zuruecknehmen: ["antraege.spar_zulage"] });
      expect(await requests()).toHaveProperty("structuredContent.sparzulageHinweis", hint);
    },
  );

  test("reads requests before a year exists and keeps a stored allowance on conflict", async () => {
    const args = { jahr: 2025 };
    expect(await call("get_antraege", args)).toMatchObject({
      structuredContent: {
        ...args,
        antraege: { spar_zulage: false, kist_kap: false, verlustfeststellung: false },
        kap: { guenstiger: false },
        hilfen: { spar_zulage: expect.stringContaining("vermögenswirksame") },
      },
      _meta: { canWrite: true },
    });
    const token = other.tokens.access_token;
    await call("update_year_angaben", { ...args, kap: { sparer_pb_nicht_erklaert_cent: 1234 } }, token);
    expect(await call("update_year_angaben", { ...args, kap: { guenstiger: true } }, token)).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringContaining("Sparer-Pauschbetrag") },
    });
    expect(await call("get_year_status", args, token)).toHaveProperty(
      "structuredContent.angaben.kap.sparer_pb_nicht_erklaert_cent",
      1234,
    );
  });

  test("keeps the web-only proceeds out of MCP and preserves them on updates", async () => {
    const token = other.tokens.access_token;
    createEntry(other.user.id, 2026, {
      kind: "so.veraeusserung",
      titel: "Kryptoverkauf",
      herkunft: "nutzer",
      via: "web",
      payload: {
        asset: "BTC",
        plattform: "Beispielbörse",
        angeschafft_am: "2026-01-02",
        veraeussert_am: "2026-02-01",
        erloes_cent: 5000,
        anschaffung_cent: 3000,
        wk_cent: 0,
      },
    });
    const status = await call("get_year_status", { jahr: 2026 }, token);
    expect(status).toMatchObject({
      structuredContent: {
        serverMeldungen: {
          fehler: expect.arrayContaining([
            expect.objectContaining({
              code: "krypto-ausserhalb-frist",
              text: expect.stringMatching(/get_year_status.*yearUrl.*0 €/),
            }),
          ]),
        },
      },
    });
    saveProfile(other.user.id, profile);
    acknowledgeEricNotice(other.user.id);
    expect(await call("validate_year", { jahr: 2026 }, token)).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringMatching(/get_year_status.*yearUrl.*0 €/) },
    });
    database.$client.run("delete from profiles where user_id = ?", [other.user.id]);
    upsertTaxYear(other.user.id, 2026, { ...defaultAngaben, krypto_ausserhalb_frist_cent: 12345 });
    for (const result of [
      await call("get_year_status", { jahr: 2026 }, token),
      await call("update_year_angaben", { jahr: 2026, beruf: "IT" }, token),
    ]) {
      expect(result).toHaveProperty("structuredContent.angaben");
      expect(JSON.stringify(result)).not.toContain("krypto_ausserhalb_frist_cent");
      expect(JSON.stringify(result)).not.toContain("E0305003");
    }
    expect((await getTaxYear(other.user.id, 2026)).angaben.krypto_ausserhalb_frist_cent).toBe(12345);
  });

  test("lists only imported entries with the same title redaction as list_entries", async () => {
    const args = { jahr: 2025 };
    expect(await call("get_bescheinigungen", args)).toHaveProperty("structuredContent.entries", []);
    importEdaten(owner.user.id, 2025, {
      vorhandeneIds: [],
      belege: [
        {
          id: "income",
          titel: `Lohnersatz ${profile.person.name}`,
          entry: { kind: "est1a.lohnersatz", payload: { betrag_cent: 41_001, ausland: false } },
        },
      ],
    });
    createEntry(owner.user.id, 2025, { kind: "offen", payload: {}, titel: "Eigen", herkunft: "nutzer", via: "web" });
    const result = await call("get_bescheinigungen", args);
    expect(result.structuredContent).toMatchObject({
      ...args,
      url: new URL("/bescheinigungen/2025", WEB_ORIGIN).href,
      entries: [{ titel: "Lohnersatz [geschwärzt]", amountCent: 41_001, herkunft: "edaten" }],
    });
    expect(await call("get_year_status", args)).toHaveProperty(
      "structuredContent.vorschau.veranlagung.hinweis",
      "Noch kein Arbeitslohn erfasst. Mit Arbeitslohn wäre die Abgabe Pflicht, Frist 31.07.2026.",
    );
    database.$client.run("delete from tax_years where user_id = ? and jahr = ?", [owner.user.id, args.jahr]);
  });

  test("derives commutes across a move and protects calendar exceptions", async () => {
    const missing = { art: "fahrt", staette_id: "missing", ab: "2023-02-01", bis: "2023-02-01" };
    expect(await call("add_ausnahme", missing)).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringMatching(/get_profile_status.*profileUrl/) },
    });
    expect(await call("add_ausnahme", missing, writeOnly)).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: "Die Tätigkeitsstätte gibt es im Profil nicht." },
    });
    const regelId = resultField(
      await call("add_tagesregel", {
        art: "fahrt",
        staette_id: "reference-workplace",
        wochentage: [1, 2, 3],
        alle_n_wochen: 1,
        ab: `${jahr}-01-02`,
      }),
      "id",
    );
    const urlaubId = resultField(
      await call("add_ausnahme", { art: "urlaub", ab: `${jahr}-08-07`, bis: `${jahr}-08-11` }),
      "id",
    );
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
    expect(JSON.stringify([kalender.content, kalender.structuredContent])).not.toContain("feiertag");
    expect(await call("delete_ausnahme", { id: urlaubId }, other.tokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 404 },
    });
    expect(await call("delete_ausnahme", { id: urlaubId })).toMatchObject({
      structuredContent: { deleted: true },
    });
    expect(await call("delete_tagesregel", { id: regelId })).toMatchObject({
      structuredContent: { deleted: true },
    });
  });

  test("preserves profile name fragments in ordinary entry titles", async () => {
    const titel = "Miete Januar / Fahrt Heidelberg";
    const year = upsertTaxYear(other.user.id, 2025, defaultAngaben);
    const token = other.tokens.access_token;
    try {
      saveProfile(other.user.id, { ...profile, person: { ...profile.person, vorname: "Jan", name: "Berg" } });
      const added = await call(
        "add_entry",
        { jahr: year.jahr, kind: "offen", titel, herkunft: "nutzer", payload: {} },
        token,
      );
      expect(added).toHaveProperty("structuredContent.titel", titel);
      await call("delete_entry", { jahr: year.jahr, id: resultField(added, "id") }, token);
    } finally {
      database.$client.run("delete from profiles where user_id = ?", [other.user.id]);
      database.$client.run("delete from tax_years where id = ?", [year.id]);
    }
  });

  test("keeps the calendar card independent of the Bundesland and honors year locks", async () => {
    const year = upsertTaxYear(other.user.id, 2025, defaultAngaben);
    const token = other.tokens.access_token;
    const rule = await call(
      "add_tagesregel",
      {
        art: "homeoffice",
        wochentage: [1, 2, 3, 4, 5],
        alle_n_wochen: 1,
        ab: "2025-06-01",
        bis: "2025-06-30",
      },
      token,
    );
    const calendar = async (bufa: string) => {
      saveProfile(other.user.id, {
        ...profile,
        bufa,
        stnr13: undefined,
        person: { ...profile.person, vorname: "Jan", name: "Berg" },
        staetten: [{ ...profile.staetten[0]!, ki_name: "Büro Heidelberg" }],
      });
      return await call("get_kalender", { jahr: 2025, monat: 6 }, token);
    };
    try {
      const first = await calendar("5101");
      const second = await calendar("1101");
      expect(first).toMatchObject({
        _meta: {
          monat: 6,
          canWrite: true,
          staetten: [{ name: "Büro Heidelberg" }],
          tage: expect.any(Array),
        },
      });
      expect(first).toHaveProperty("_meta.tage.0.art", "feiertag");
      expect(first).toHaveProperty("_meta.tage.169.art", "homeoffice");
      expect(first).not.toHaveProperty("structuredContent.tage");
      expect(first).not.toHaveProperty("structuredContent.monat");
      expect(first["_meta"]).toEqual(second["_meta"]);
      expect(first).toHaveProperty("structuredContent.homeofficeTage", 19);
      expect(second).toHaveProperty("structuredContent.homeofficeTage", 20);
      submittingTaxYears.add(year.id);
      expect(await calendar("5101")).toHaveProperty("_meta.canWrite", false);
      expect(await call("get_antraege", { jahr: 2025 }, token)).toHaveProperty("_meta.canWrite", false);
      expect(await call("get_year_status", { jahr: 2025 }, token)).toHaveProperty("_meta.canWrite", false);
      expect(await call("get_bescheinigungen", { jahr: 2025 }, token)).toHaveProperty("structuredContent.locked", true);
      expect(await call("list_entries", { jahr: 2025 }, token)).toHaveProperty("_meta.canWrite", false);
    } finally {
      submittingTaxYears.delete(year.id);
      await call("delete_tagesregel", { id: resultField(rule, "id") }, token);
      database.$client.run("delete from profiles where user_id = ?", [other.user.id]);
      database.$client.run("delete from tax_years where id = ?", [year.id]);
    }
  });

  test.each([
    {
      kind: "n.arbeitsmittel",
      payload: { ...entry.payload, nutzungsdauer_jahre: 4, ist_computer: false },
      changes: { betrag_cent: 38900 },
    },
    {
      kind: "n.reise",
      payload: { tage: 3, km_gefahren: 110, fahrzeug: "pkw", erstattung_cent: 1050 },
      changes: { tage: 4 },
    },
    {
      kind: "kap.ohne_abzug",
      payload: {
        quelle_label: profile.staetten[0]!.label,
        inland: true,
        ertraege_cent: 50000,
        verlust_sonst_cent: 300,
      },
      changes: { ertraege_cent: 52500 },
    },
  ])(
    "round-trips the card through MCP without replacing hidden fields for $kind",
    async ({ kind, payload, changes }) => {
      const input = {
        jahr: 2025,
        datum: "2025-02-02",
        titel: `Kauf ${profile.staetten[0]!.label}`,
        kind,
        payload,
        herkunft: "beleg",
        document_id: classCDocId,
        idempotency_key: `test-${kind}`,
      };
      const added = await call("add_entry", input);
      const card = savedEntry.parse(added.structuredContent);
      expect(card.titel).toBe("Kauf [geschwärzt]");
      const args = entryUpdate(2025, card, changes);
      expect(args).not.toHaveProperty("idempotency_key");
      const updated = await call("update_entry", args);
      expect(updated).toHaveProperty("structuredContent.id", card.id);
      expect(listEntries(owner.user.id, 2025).find((row) => row.id === card.id)).toMatchObject({
        kind,
        titel: input.titel,
        herkunft: input.herkunft,
        datum: input.datum,
        documentId: classCDocId,
        idempotencyKey: input.idempotency_key,
        payload: { ...payload, ...changes },
      });
      await call("delete_entry", { jahr: 2025, id: card.id });
    },
  );

  test("masks private values in the card and refuses stale deletions", async () => {
    const created = await call("add_entry", {
      ...entry,
      jahr: 2025,
      datum: "2025-01-02",
      titel: `Monitor ${profile.staetten[0]!.label}`,
    });
    expect(created).toMatchObject({
      _meta: { jahr: 2025, amountCent: 19999 },
      structuredContent: { titel: "Monitor [geschwärzt]" },
    });
    const id = resultField(created, "id");
    const updated = await call("update_entry", {
      ...entry,
      jahr: 2025,
      datum: "2025-01-02",
      id,
      expected_updated_at: resultField(created, "updatedAt"),
      titel: "Monitor [geschwärzt]",
    });
    expect(
      await call("delete_entry", { jahr: 2025, id, expected_updated_at: resultField(created, "updatedAt") }),
    ).toMatchObject({ isError: true, structuredContent: { status: 409 } });
    expect(listEntries(owner.user.id, 2025).find((row) => row.id === id)?.titel).toBe(
      `Monitor ${profile.staetten[0]!.label}`,
    );
    expect(
      await call("delete_entry", { jahr: 2025, id, expected_updated_at: resultField(updated, "updatedAt") }),
    ).toHaveProperty("structuredContent.deleted", true);
  });

  test("returns statutory amounts and the preview for an empty year", async () => {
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
        versand: { status: "offen", am: null },
        vorschau: {
          werbungskostenCent: 0,
          veranlagung: { art: "antrag", frist: "2027-12-31", festsetzungBis: "2027-12-31" },
        },
      },
    });
    expect(await call("list_entries", { jahr })).toMatchObject({ structuredContent: { entries: [] } });
  });

  test("preserves masked employer names and rejects fabricated redactions", async () => {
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
        kist_cent: 100,
        rv_an_cent: 0,
        rv_ag_cent: 0,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    };
    const masked = { payload: { arbeitgeber_label: "[geschwärzt]" } };
    expect(await call("add_entry", payslip)).toMatchObject({ structuredContent: masked });
    const status = await call("get_year_status", { jahr: payslip.jahr });
    expect(status.structuredContent).toHaveProperty("serverMeldungen.hinweise", [
      expect.objectContaining({
        code: "sa-kirchensteuer-erstattung",
        text: expect.stringMatching(/sa\.kirchensteuer.*erstattet/),
      }),
    ]);
    expect(JSON.stringify(status)).not.toMatch(/religion/i);
    expect(await call("list_entries", { jahr: 2024 })).toMatchObject({ structuredContent: { entries: [masked] } });
    const payslipId = listEntries(owner.user.id, 2024)[0]!.id;
    expect(
      await call("update_entry", {
        ...payslip,
        id: payslipId,
        payload: { ...payslip.payload, ...masked.payload, brutto_cent: 200_000 },
      }),
    ).toMatchObject({ structuredContent: masked });
    expect(listEntries(owner.user.id, 2024)[0]?.payload).toMatchObject({ ...payslip.payload, brutto_cent: 200_000 });
    const beforeMaskedWrites = listEntries(owner.user.id, 2024);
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
    expect(listEntries(owner.user.id, 2024)).toEqual(beforeMaskedWrites);
    await call("delete_entry", { jahr: 2024, id: payslipId });
  });

  test("preserves private titles on edits and masks linked entries", async () => {
    const workplaceEntry = createWorkplaceEntry();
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
    expect(listEntries(owner.user.id, 2024)[0]?.titel).toBe(workplaceEntry.titel);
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
  });

  test("masks every private value in titles and labels and restores them on edits", async () => {
    const titel = privateValues.join(" | ");
    const quelle_label = `Konto ${profile.person.name}`;
    const { id } = createEntry(owner.user.id, jahr, {
      kind: "kap.ohne_abzug",
      titel,
      payload: { quelle_label, inland: true, ertraege_cent: 100 },
      herkunft: "nutzer",
      via: "web",
    });
    const { structuredContent } = (await call("list_entries", { jahr })) as {
      structuredContent: { entries: [{ titel: string; payload: object }] };
    };
    const [masked] = structuredContent.entries;
    expect(masked.payload).toMatchObject({ quelle_label: "Konto [geschwärzt]" });
    await call("update_entry", {
      jahr,
      id,
      kind: "kap.ohne_abzug",
      titel: masked.titel,
      payload: { ...masked.payload, ertraege_cent: 200 },
      herkunft: "nutzer",
    });
    expect(listEntries(owner.user.id, jahr)).toMatchObject([{ titel, payload: { quelle_label, ertraege_cent: 200 } }]);
  });

  test("masks alternative spellings in filenames and keeps ordinary words readable", async () => {
    saveProfile(other.user.id, {
      ...profile,
      person: {
        ...profile.person,
        name: "Müller-Søndergård",
        vorname: "Jörg Lukasz Yildiz",
        idnr: "86095742719",
        geburtsdatum: "1991-03-12",
      },
      adressen: [{ id: "home", strasse: "Gänseweg", hausnr: "64", plz: "46537", ort: "Au" }],
      telefon: "+49 170 5551234",
      bufa: "5101",
      stnr13: "5101012345678",
      bank: { ...profile.bank, inhaber: "Ng" },
    });
    const spellings = {
      "Lohn_Mu\u0308ller.pdf": "Lohn_[geschwärzt].pdf",
      "Lohn_Mueller.pdf": "Lohn_[geschwärzt].pdf",
      "Lohn_Joerg.pdf": "Lohn_[geschwärzt].pdf",
      "joergmueller.pdf": "[geschwärzt].pdf",
      "LohnJörgMüller.pdf": "Lohn[geschwärzt].pdf",
      "Lohn_Łukasz.pdf": "Lohn_[geschwärzt].pdf",
      "Lohn_ŁU-KASZ.pdf": "Lohn_[geschwärzt].pdf",
      "Lohn_Yıldız.pdf": "Lohn_[geschwärzt].pdf",
      "Lohn_SOENDER_GAARD.pdf": "Lohn_[geschwärzt].pdf",
      "Lohn_Ng.pdf": "Lohn_[geschwärzt].pdf",
      "Mietvertrag_Gaenseweg_64.pdf": "Mietvertrag_[geschwärzt].pdf",
      "geb_12031991.pdf": "geb_[geschwärzt].pdf",
      "geb_19910312.pdf": "geb_[geschwärzt].pdf",
      "geb_12_03_1991.pdf": "geb_[geschwärzt].pdf",
      "geb_12.3.1991.pdf": "geb_[geschwärzt].pdf",
      "Girokonto_0013784926_Kontoauszug_20250101.pdf": "Girokonto_[geschwärzt]_Kontoauszug_20250101.pdf",
      "Kontoauszug_DE71.2105.0170.0013.7849.26.pdf": "Kontoauszug_[geschwärzt].pdf",
      "IdNr_86.095.742.719.pdf": "IdNr_[geschwärzt].pdf",
      "Steuernr_101_1234_5678.pdf": "Steuernr_[geschwärzt].pdf",
      "Steuernr_01-12345678.pdf": "Steuernr_[geschwärzt].pdf",
      "Tel_0170_5551234.pdf": "Tel_[geschwärzt].pdf",
      "Tel_0049 170 5551234.pdf": "Tel_[geschwärzt].pdf",
      "Rechnung_46537_Au.pdf": "Rechnung_[geschwärzt]_[geschwärzt].pdf",
      "Ausgaben Laptop 64 GB 1.299,00 EUR 2023.pdf": "Ausgaben Laptop 64 GB 1.299,00 EUR 2023.pdf",
      "Miete 5101 € und 46537,20.pdf": "Miete 5101 € und 46537,20.pdf",
    };
    const rows = Object.entries(spellings).map(([filename, expected], index) => ({
      id: crypto.randomUUID(),
      filename,
      expected,
      sha256: String(index).padStart(64, "0"),
    }));
    database
      .insert(documents)
      .values(
        rows.map(({ id, filename, sha256 }) => ({
          id,
          filename,
          sha256,
          userId: other.user.id,
          storageKey: `${other.user.id}/${id}.enc`,
          mime: "application/pdf",
          size: 1,
          klasse: "C" as const,
          via: "web",
        })),
      )
      .run();
    expect(await call("list_documents", {}, other.tokens.access_token)).toMatchObject({
      structuredContent: {
        documents: expect.arrayContaining(
          rows.map(({ id, expected }) => expect.objectContaining({ id, filename: expected })),
        ),
      },
    });
  });

  test("logs only the error name when a tool fails unexpectedly", async () => {
    expect(await call("delete_entry", { jahr, id: "missing" })).toMatchObject({ structuredContent: { status: 404 } });
    expect(logOutput(logs)).not.toContain('"level":"error"');
    database.$client.run("update profiles set data_enc = x'00' where user_id = ?", [owner.user.id]);
    expect(await call("get_profile_status")).toMatchObject({
      isError: true,
      structuredContent: { status: 500, message: expect.stringContaining("später") },
    });
    const errors = logOutput(logs)
      .split("\n")
      .filter((line) => line.includes('"level":"error"'));
    expect(errors.map((line) => JSON.parse(line))).toEqual([
      { time: expect.any(String), level: "error", event: "mcp_tool_failed", code: "Error" },
    ]);
  });

  test("rejects an equipment update without the work share and preserves the original share", async () => {
    const monitor = { ...entry, idempotency_key: "shared-monitor" };
    const added = await call("add_entry", { ...monitor, payload: { ...entry.payload, beruflicher_anteil_pct: 50 } });
    const id = resultField(added, "id");
    const { betrag_cent, ust_pct } = entry.payload;
    const update = await call("update_entry", { ...monitor, id, titel: "Monitor", payload: { betrag_cent, ust_pct } });
    expect(update).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringContaining("beruflicher_anteil_pct") },
    });
    expect(listEntries(owner.user.id, jahr).find((row) => row.id === id)?.payload).toMatchObject({
      beruflicher_anteil_pct: 50,
    });
    await call("delete_entry", { jahr, id });
  });

  test("rejects invalid entries without echoing private input", async () => {
    const workplaceEntry = createWorkplaceEntry();
    expect(await call("add_entry", { ...entry, via: profile.person.vorname, userId: other.user.id })).toMatchObject({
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
    expect(await call("add_entry", { ...entry, jahr: 2027 })).toMatchObject({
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
  });

  test("includes prior depreciation without creating the missing year or listing the original purchase", async () => {
    const { priorDeskId, id } = await prepareYear();
    expect(await call("get_year_status", { jahr })).toMatchObject({
      structuredContent: {
        summary: { entryCount: 1, werbungskostenCent: 59_999 },
        herleitung: expect.arrayContaining([
          expect.objectContaining({
            posten: [expect.objectContaining({ id: priorDeskId }), expect.objectContaining({ id })],
          }),
        ]),
      },
    });
    const missing = { jahr: 2024 };
    expect(await call("get_year_status", missing)).toMatchObject({
      structuredContent: {
        ...missing,
        angaben: defaultAngaben,
        status: "entwurf",
        hasProfile: true,
        summary: { entryCount: 0, werbungskostenCent: 40_000 },
        vorschau: { werbungskostenCent: 40_000 },
        herleitung: expect.arrayContaining([
          expect.objectContaining({
            entryIds: [priorDeskId],
            posten: [
              {
                id: priorDeskId,
                kaufdatum: "2022-01-10",
                titel: "Schreibtisch [geschwärzt] [geschwärzt]",
                afaCent: 40_000,
              },
            ],
          }),
        ]),
        serverMeldungen: {
          fehler: [{ code: "beruf-fehlt", text: expect.stringContaining("Jahresangaben"), ref: { angabe: "beruf" } }],
        },
        submission: null,
      },
    });
    expect(await call("list_entries", { ...missing, kind: entry.kind })).toMatchObject({
      structuredContent: { entries: [] },
    });
    expect(await call("get_year_status")).toMatchObject({ structuredContent: { years: [{ jahr }, { jahr: 2022 }] } });
  });

  test("redacts prior-year depreciation and limits write-only year updates", async () => {
    const { id, priorDeskId } = await prepareYear();
    expect(await call("update_year_angaben", { jahr, beruf: profile.person.name })).toHaveProperty(
      "structuredContent.angaben.beruf",
      "[geschwärzt]",
    );
    const next = await call("get_year_status", { jahr: jahr + 1 });
    expect(next).toHaveProperty("structuredContent.jahrescheck.offen", expect.arrayContaining(["beruf"]));
    expect(next).not.toHaveProperty("structuredContent.jahrescheck.beruf");
    expect(await call("update_year_angaben", { jahr: jahr + 1, elstam_freibetrag: false })).not.toHaveProperty(
      "structuredContent.jahrescheck.beruf",
    );
    expect(await call("get_year_status", { jahr })).toMatchObject({
      structuredContent: {
        angaben: { ergaenzend: "vertieft" },
        herleitung: expect.arrayContaining([
          expect.objectContaining({
            anlage: "N",
            feldkennung: "E0204403",
            entryIds: expect.arrayContaining([priorDeskId, id]),
            posten: expect.arrayContaining([
              expect.objectContaining({
                id: priorDeskId,
                titel: "Schreibtisch [geschwärzt] [geschwärzt]",
                kaufdatum: "2022-01-10",
                afaCent: 40_000,
              }),
            ]),
          }),
        ]),
      },
    });
    expect(await call("list_entries", { jahr })).toMatchObject({ structuredContent: { entries: [{ id }] } });
    const writeOnlyAngaben = await call("update_year_angaben", { jahr }, writeOnly);
    expect(writeOnlyAngaben).toHaveProperty("structuredContent", { jahr, updated: true });
    expect(await call("get_year_status")).toMatchObject({
      structuredContent: { years: expect.arrayContaining([expect.objectContaining({ jahr, status: "entwurf" })]) },
    });
  });

  test("isolates entries by account and protects retries, edits and document links", async () => {
    const { created, id, updatedAt: initialUpdatedAt } = await addMonitor();
    expect(created).toMatchObject({ structuredContent: { via: clientId, documentId: classCDocId } });
    expect(await call("add_entry", { ...entry, document_id: classCDocId })).toEqual(created);
    expect(await call("add_entry", { ...entry, titel: "Anderer Monitor" })).toMatchObject({
      isError: true,
      structuredContent: { status: 409, message: expect.stringContaining("Idempotenzschlüssel") },
    });
    expect(await call("list_entries", { jahr, kind: entry.kind })).toMatchObject({
      structuredContent: { entries: [{ id }] },
    });
    expect(await call("list_entries", { jahr, kind: "lstb" })).toMatchObject({ structuredContent: { entries: [] } });

    expect(await call("list_entries", { jahr }, other.tokens.access_token)).toMatchObject({
      structuredContent: { entries: [] },
    });
    expect(await call("update_entry", { ...entry, id }, other.tokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 404 },
    });
    expect(await call("delete_entry", { jahr, id }, other.tokens.access_token)).toMatchObject({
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
    const secondUpdatedAt = resultField(preservedDocUpdate, "updatedAt");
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
  });

  test("rejects wallet addresses and long holding periods and protects private year notes", async () => {
    await prepareYear();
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
    const certificateId = resultField(certificate, "id");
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
        jahrescheck: {
          offen: expect.arrayContaining(["kap"]),
          hilfen: {
            guenstiger: expect.stringContaining("persönliche"),
            ueberpruefung: expect.stringContaining("Sparer-Pauschbetrag"),
          },
        },
        summary: { kap: { eintraege: 1, ertraegeCent: 120_000 } },
        vorschau: { kap: { ertraegeCent: 120_000, steuerabzugCent: 5_275 }, so: { eintraege: 0 } },
        serverMeldungen: {
          fehler: [{ code: "kap-antrag", ref: { angabe: "kap" } }],
          hinweise: [{ code: "profile", ref: { profile: "profile" } }],
        },
      },
    });
    expect(JSON.stringify(kapStatus)).not.toMatch(/kap-kist-antrag|kist_kap|Kirchensteuer|Bankbescheinigung/);
    expect(JSON.stringify(await call("get_antraege", { jahr }))).not.toMatch(
      /kap-kist-antrag|Bankbescheinigung|Religionsangaben/,
    );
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
    expect((await getTaxYear(owner.user.id, jahr)).angaben.ergaenzend_text).toBe(rawEricText);
    expect(await call("delete_entry", { jahr, id: certificateId })).toMatchObject({
      structuredContent: { deleted: true },
    });
  });

  test("hides private validation errors and hints in year status", async () => {
    await prepareYear();
    saveProfile(owner.user.id, {
      ...profile,
      bufa: "9101",
      stnr13: "9101047392816",
      person: { ...profile.person, geburtsdatum: "2026-01-01" },
    });
    const validation = await getValidation(owner.user.id, jahr);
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
  });

  const successfulTest = "Testübermittlung erfolgreich. Noch nicht abgegeben.";
  test.each([
    ["sende", 0, "uebermittelt", undefined],
    ["sende", USER_CONFIRMED_ERIC_CODE, "uebermittelt", undefined],
    ["sende", UNCONFIRMED_ERIC_CODE, "unklar", undefined],
    ["sende", USER_NOT_RECEIVED_ERIC_CODE, "offen", successfulTest],
    ["sende", 610101210, "offen", successfulTest],
    ["sende_test", 0, "offen", "Testübermittlung für einen früheren Stand. Noch nicht abgegeben."],
    ["sende_test", 610101210, "offen", undefined],
  ] as const)("separates stale validation from %s (%i)", async (mode, ericCode, status, hinweis) => {
    const year = upsertTaxYear(owner.user.id, 2024, defaultAngaben);
    const args = { jahr: year.jahr };
    const { eingabenSha256 } = await getValidation(owner.user.id, 2024);
    const attempt = {
      taxYearId: year.id,
      datenart: "ESt_2024",
      eingabenSha256: "stale",
      ticket: "private-ticket",
      telenummer: "private-number",
      transferticket: "private-transfer",
    };
    const createdAt = new Date("2026-04-21T08:00:00Z");
    database
      .insert(submissions)
      .values([
        {
          ...attempt,
          mode: "validiere",
          ericCode: 0,
          createdAt: new Date("2026-04-20T08:00:00Z"),
          meldungen: [{ art: "hinweis", ref: { profile: "bank" }, text: rawEricText }],
        },
        {
          ...attempt,
          mode: "sende_test",
          ericCode: 0,
          eingabenSha256,
          createdAt: new Date("2026-04-20T09:00:00Z"),
          meldungen: [],
        },
        { ...attempt, mode, ericCode, createdAt, meldungen: [] },
      ])
      .run();
    try {
      const result = await call("get_year_status", args);
      expect(result).toHaveProperty("_meta.canWrite", status === "offen");
      expect(result.structuredContent).toMatchObject({
        submission: {
          mode: "validiere",
          stale: true,
          meldungen: [{ text: expect.stringMatching(/get_profile_status.*profileUrl/) }],
        },
      });
      expect(result.structuredContent).toHaveProperty("versand", {
        status,
        am: status === "offen" ? null : createdAt.toISOString(),
        ...(hinweis && { hinweis }),
      });
      expect(JSON.stringify(result)).not.toMatch(/ticket|telenummer|protokoll|filename|private-|erneut senden/i);
      if (status === "unklar") {
        submittingTaxYears.add(year.id);
        expect(await call("get_year_status", args)).toHaveProperty("structuredContent.versand", {
          status,
          am: createdAt.toISOString(),
        });
        submittingTaxYears.delete(year.id);
        expect(await call("add_ausnahme", { art: "urlaub", ab: "2023-12-30", bis: "2024-01-03" })).toMatchObject({
          isError: true,
          structuredContent: { status: 409, message: expect.stringContaining("get_year_status(2024)") },
        });
        expect(await call("update_year_angaben", { ...args, beruf: "IT" }, writeOnly)).toMatchObject({
          isError: true,
          structuredContent: { status: 409, message: expect.stringMatching(/unklar.*Finanzamt/) },
        });
        expect(await call("update_year_angaben", { ...args, beruf: "IT" })).toMatchObject({
          isError: true,
          structuredContent: {
            status: 409,
            message: expect.stringMatching(/Nicht erneut senden.*get_year_status.*declarationUrl/),
          },
        });
      }
    } finally {
      submittingTaxYears.delete(year.id);
    }
  });

  test("requires notice and profile and redacts failed and successful ERiC checks", async () => {
    const { id } = await prepareYear();
    acknowledgeEricNotice(owner.user.id);
    const complete = await call("get_profile_status");
    expect(complete).toHaveProperty("structuredContent.ericNoticeAcknowledged", true);
    expect(complete.structuredContent).not.toHaveProperty("setupUrl");
    database.$client.run("delete from eric_notice_acknowledgements where user_id = ?", [other.user.id]);
    expect(await call("validate_year", { jahr }, other.tokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: {
        status: 403,
        message: expect.stringMatching(/get_profile_status.*ELSTER-Datenschutzhinweise.*setupUrl/),
      },
    });
    acknowledgeEricNotice(other.user.id);
    expect(await call("validate_year", { jahr }, other.tokens.access_token)).toMatchObject({
      isError: true,
      structuredContent: { status: 422, message: expect.stringMatching(/get_profile_status.*Steuerprofil.*setupUrl/) },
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
          { art: "fehler", text: expect.stringMatching(/get_profile_status.*profileUrl/) },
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
  });

  test("rejects MCP tokens on web-only routes", async () => {
    const authorization = `Bearer ${owner.tokens.access_token}`;
    const uploadForm = new FormData();
    uploadForm.set("file", new File(["%PDF-1.7\n%%EOF"], "test.pdf", { type: "application/pdf" }));
    uploadForm.set("klasse", "B");
    const webOnlyRequests: Array<[string, RequestInit]> = [
      ["/api/v1/profile", { method: "GET", headers: { authorization } }],
      [
        "/api/v1/profile",
        {
          method: "PUT",
          headers: { authorization, "content-type": "application/json" },
          body: JSON.stringify(profile),
        },
      ],
      [`/api/v1/years/${jahr}/preview.pdf`, { method: "GET", headers: { authorization } }],
      ["/api/v1/documents", { method: "GET", headers: { authorization } }],
      ["/api/v1/documents", { method: "POST", headers: { authorization }, body: uploadForm }],
      [`/api/v1/documents/${classBDocId}/content`, { method: "GET", headers: { authorization } }],
      [`/api/v1/documents/${classBDocId}`, { method: "DELETE", headers: { authorization } }],
    ];
    const responses = await Promise.all(webOnlyRequests.map(([path, init]) => request(path, init)));
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401, 401]);
  });
});

test.each([
  ["Søndergård", ["Søndergård", "Sondergard", "Soendergaard", "Sondergaard", "Soendergard"]],
  ["Soendergaard", ["SØNDERGÅRD", "Søndergård"]],
  ["Sondergard", ["Søndergård", "Sønderga\u030ard"]],
  ["Søren", ["So-eren", "Soren"]],
  ["Soeren", ["Sø-ren", "SØREN"]],
  ["Læssøe", ["Laessoe", "LÆSSØE"]],
  ["Þorðœ", ["THORDOE", "Thordoe"]],
  ["Thaerae", ["Þæræ", "ÞÆRÆ"]],
  ["Hantid", ["Ħaŋŧıđ", "ĦAŊŦIĐ"]],
  ["Yıldız", ["YILDIZ", "Yildiz"]],
])("redacts Latin spellings of %s without losing adjacent characters", (name, spellings) => {
  const redact = createRedactor([
    { person: { name }, adressen: [], bank: { keine: true }, religion: [], staetten: [] },
  ]);
  for (const spelling of spellings) {
    expect(redact(`Lohn_(${spelling})_42,50 €`)).toBe("Lohn_([geschwärzt])_42,50 €");
  }
});

test("keeps plain vowels distinct from German umlauts", () => {
  const redact = createRedactor([
    { person: { vorname: "Bär", name: "Schön" }, adressen: [], bank: { keine: true }, religion: [], staetten: [] },
  ]);
  expect(redact("Baer hat schon 42,50 € bar an Schoen gezahlt")).toBe(
    "[geschwärzt] hat schon 42,50 € bar an [geschwärzt] gezahlt",
  );
});

test("redacts names, addresses and workplaces without hitting ordinary words, numbers or suffixes", () => {
  const draft = {
    person: { vorname: "Jan Peter", name: "von Berg" },
    adressen: [
      { id: "home", strasse: "Marktstraße", hausnr: "5", plz: "47051", ort: "Duisburg" },
      { id: "undated", strasse: "Rue de Test", hausnr: "8", ort: "Duisburg", plz_ausland: "BE-1000", staat: "Belgien" },
      { id: "abroad", strasse: "Lange Gasse", hausnr: "7", ort: "Praha", plz_ausland: "110 00", staat: "Tschechien" },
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
      { id: "short", label: "C&A", strasse: "Ringallee 10-12", plz: "46535", ort: "Dinslaken", von: "2023-01-01" },
      { id: "digits", label: "1&1", strasse: "Hafen 1", plz: "46535", ort: "Dinslaken", von: "2023-01-01" },
      { id: "plain", label: "Arbeit", strasse: "Kai 3", plz: "46535", ort: "Dinslaken", von: "2023-01-01" },
    ],
  } satisfies ProfileDraft;
  const redact = createRedactor([draft]);
  expect(redact("Altweg 12a / Marktstraße 5")).toBe("[geschwärzt] / [geschwärzt]");
  expect(redact("Nordbau Altweg 12a")).toBe("[geschwärzt]");
  expect(redact("Rue de Test 8 BE-1000 Belgien")).toBe("[geschwärzt] [geschwärzt] [geschwärzt]");
  expect(redact("110 00 Praha")).toBe("[geschwärzt] [geschwärzt]");
  expect(redact("USB-A Kabel 12 Altweg")).toBe("USB-A Kabel 12 [geschwärzt]");
  expect(redact("Fahrt nach Au (Ausgaben 2025)")).toBe("Fahrt nach [geschwärzt] (Ausgaben 2025)");
  expect(redact("Fahrt 46535 Dinslaken")).toBe("Fahrt [geschwärzt] [geschwärzt]");
  expect(redact("Marktstr. 5, Ringallee")).toBe("[geschwärzt], [geschwärzt]");
  expect(redact("Lohn 1&1 und C_A 2024")).toBe("Lohn [geschwärzt] und [geschwärzt] 2024");
  expect(redact("Bergs Bücher von Jan")).toBe("[geschwärzt] Bücher von [geschwärzt]");
  for (const text of ["Arbeitsmittel, Bergwerk", "Heidelberg Januar 2024", "Marktstrategie", "ca. 100 € am 1.1.2024"])
    expect(redact(text)).toBe(text);
});
