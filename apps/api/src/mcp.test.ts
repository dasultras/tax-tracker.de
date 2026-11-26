import { beforeAll, describe, expect, test } from "bun:test";
import {
  CLIENT_CAPABILITIES_META_KEY,
  LATEST_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import { mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { oauthClient, oauthClientResource, oauthResource } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { makeSignature } from "better-auth/crypto";
import { app } from "./app";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { database } from "./db";

const { API_URL } = parseEnv(process.env);
const authorizationEndpoint = "/api/auth/oauth2/authorize";
const tokenEndpoint = "/api/auth/oauth2/token";
const redirectUri = "https://mcp-client.example/callback";
const clientId = "integration-mcp-client";
const verifier = "integration-pkce-verifier-01234567890-abcdefgh";

function request(path: string, init?: RequestInit) {
  return app.handle(new Request(new URL(path, API_URL).href, init));
}

function postMcp(method: string, params: object, token: string, headers?: Record<string, string>) {
  return request("/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

async function rpcResult(response: Response): Promise<unknown> {
  expect(response.status).toBe(200);
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data?.slice(6) ?? body);
}

beforeAll(() => {
  migrateDatabase(database);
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
      grantTypes: ["authorization_code", "refresh_token"],
      scopes: [mcpStatusScope, "offline_access"],
      requirePKCE: true,
      name: "Integration Client",
    })
    .run();
  database.insert(oauthClientResource).values({ id: clientId, clientId, resourceId: mcpResource }).run();
});

describe("MCP OAuth", () => {
  test.each(["POST", "GET", "DELETE"])("challenges unauthenticated %s", async (method) => {
    const response = await request("/mcp", { method });
    expect(response.status).toBe(401);
    const metadataUrl = new URL("/.well-known/oauth-protected-resource/mcp", oauthIssuer);
    expect(response.headers.get("www-authenticate")).toContain(`Bearer resource_metadata="${metadataUrl}"`);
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
        scopes_supported: [mcpStatusScope],
      });
    },
  );

  test("publishes OAuth metadata with PKCE and CIMD, with DCR disabled by default", async () => {
    const response = await request("/.well-known/oauth-authorization-server");
    expect(response.status).toBe(200);
    const metadata = await response.json();
    expect(metadata).toMatchObject({
      issuer: oauthIssuer,
      authorization_endpoint: new URL(authorizationEndpoint, oauthIssuer).href,
      token_endpoint: new URL(tokenEndpoint, oauthIssuer).href,
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: expect.arrayContaining(["none"]),
    });
    expect(metadata).not.toHaveProperty("registration_endpoint");
  });

  test("rejects an invalid bearer token", async () => {
    const response = await postMcp("tools/list", {}, "invalid");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("invalid_token");
  });

  test.each([
    { host: "untrusted.example", origin: API_URL },
    { host: new URL(API_URL).host, origin: "https://untrusted.example" },
  ])("rejects untrusted hosts and origins: %j", async (headers) => {
    expect((await request("/mcp", { method: "POST", headers })).status).toBe(403);
  });

  test("accepts an OAuth access token and rejects it after the user loses access", async () => {
    const { internalAdapter, authCookies, secret } = await auth.$context;
    const alice = await internalAdapter.createUser(
      { email: "mcp@tax-tracker.local", name: "MCP test" },
      { method: "oauth" },
    );
    if (!alice) throw new Error("Missing test user");
    const session = await internalAdapter.createSession(alice.id);
    if (!session) throw new Error("Failed to create test session");
    const signature = await makeSignature(session.token, secret);
    const cookie = `${authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${signature}`)}`;

    const authorizeQuery = new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: `${mcpStatusScope} offline_access`,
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

    const consent = await request("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { cookie, origin: oauthIssuer, "content-type": "application/json" },
      body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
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
        client_id: clientId,
        code: code ?? "",
        redirect_uri: redirectUri,
        code_verifier: verifier,
        resource: mcpResource,
      }),
    });
    expect(exchange.status).toBe(200);
    const tokens = await exchange.json();
    if (
      !tokens ||
      typeof tokens !== "object" ||
      !("access_token" in tokens) ||
      typeof tokens.access_token !== "string" ||
      !("refresh_token" in tokens) ||
      typeof tokens.refresh_token !== "string"
    ) {
      throw new Error("Missing OAuth tokens");
    }

    expect(
      await rpcResult(
        await postMcp(
          "initialize",
          {
            protocolVersion: LATEST_PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          },
          tokens.access_token,
        ),
      ),
    ).toMatchObject({ result: { protocolVersion: LATEST_PROTOCOL_VERSION } });
    const call = { name: "get_system_status", arguments: {} };
    expect(await rpcResult(await postMcp("tools/call", call, tokens.access_token))).toMatchObject({
      result: { structuredContent: { status: "ok" } },
    });
    const modernVersion = "2026-07-28";
    expect(
      await rpcResult(
        await postMcp(
          "tools/call",
          {
            ...call,
            _meta: { [PROTOCOL_VERSION_META_KEY]: modernVersion, [CLIENT_CAPABILITIES_META_KEY]: {} },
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
