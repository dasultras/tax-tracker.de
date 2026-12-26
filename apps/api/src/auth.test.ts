import { describe, expect, spyOn, test } from "bun:test";
import { generateKeyPairSync, verify } from "node:crypto";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import { createSession as createTestSession, useTestDatabase } from "./test-support";
import { user } from "@tax-tracker/shared/db/schema";
import { createAuthEndpoint } from "better-auth/api";
import { socialProviders } from "better-auth/social-providers";
import { app } from "./app";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { readSignInProviders } from "./auth-providers";
import { database } from "./db";

useTestDatabase();

test.each(["facebook", "gitlab", "discord"] as const)(
  "only offers %s if its standard profile can create a user",
  async (id) => {
    const email = "alice@tax-tracker.local";
    using log = spyOn(console, "log").mockImplementation(() => {});
    const profiles = {
      facebook: { id: "12345", name: "Alice", email, picture: { data: { url: null } } },
      gitlab: {
        id: 42,
        state: "active",
        locked: false,
        username: "alice",
        name: "Alice",
        email,
        confirmed_at: "2026-01-01T00:00:00Z",
      },
      discord: { id: "12345", username: "alice", avatar: null, discriminator: "0", email, verified: true },
    };
    using fetch = spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected profile request"));
    if (id === "facebook")
      fetch.mockResolvedValueOnce(Response.json({ data: { is_valid: true, app_id: "fixture", user_id: "12345" } }));
    fetch.mockResolvedValueOnce(Response.json(profiles[id]));
    const provider = socialProviders[id]({ clientId: "fixture", clientSecret: "secret" });
    const profile = await provider.getUserInfo({ accessToken: "fixture" });
    expect(profile?.user.email).toBe(email);
    const { internalAdapter } = await auth.$context;
    const created = await internalAdapter.createUser(
      { email, name: "Alice", emailVerified: profile?.user.emailVerified === true },
      { method: "oauth" },
    );
    expect(Boolean(created)).toBe(id === "discord");
    const prefix = id.toUpperCase();
    const config = readSignInProviders({ [`${prefix}_CLIENT_ID`]: "fixture", [`${prefix}_CLIENT_SECRET`]: "secret" });
    expect(id in config.socialProviders).toBe(Boolean(created));
    expect(log.mock.calls).toHaveLength(created ? 0 : 1);
  },
);

test("publishes sign-in methods and logs skipped settings without credentials", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
        import { app } from "./app";
        const response = await app.handle(new Request("http://localhost/api/v1/sign-in-methods"));
        console.log(await response.text());
      `,
    ],
    {
      cwd: import.meta.dir,
      env: {
        DATABASE_PATH: ":memory:",
        GITHUB_CLIENT_ID: "hidden-id",
        GITHUB_CLIENT_SECRET: "hidden-secret",
        DISCORD_CLIENT_ID: "hidden-id",
        DISCORD_CLIENT_SECRET: "hidden-secret",
        GOOGLE_CLIENT_ID: "hidden-id",
        GOOGLE_CLIENT_SECRET: "  ",
        MICROSOFT_CLIENT_SECRET: "hidden-secret",
        SPOTIFY_CLIENT_ID: "hidden-id",
        SPOTIFY_CLIENT_SECRET: "hidden-secret",
      },
      stdout: "pipe",
    },
  );
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  expect(output).not.toContain("hidden-");
  const lines = output.trim().split("\n");
  expect(JSON.parse(lines.pop()!)).toEqual({
    providers: [
      { id: "discord", name: "Discord" },
      { id: "github", name: "GitHub" },
    ],
    passkeyRpId: "localhost",
    oidcUnavailable: false,
  });
  expect(lines).toHaveLength(3);
  expect(output).toContain("GOOGLE_CLIENT_SECRET");
  expect(output).toContain("MICROSOFT_CLIENT_ID");
  expect(output).toContain("spotify");
});

test("shares OIDC discovery, times out and retries without blocking Google or passkeys", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
        import { migrateDatabase } from "@tax-tracker/shared/db";
        const discovery = Promise.withResolvers();
        let requests = 0;
        let started;
        const metadata = () => Response.json({
          issuer: "https://id.example.com",
          jwks_uri: "https://id.example.com/jwks",
          authorization_endpoint: "https://id.example.com/authorize",
          token_endpoint: "https://id.example.com/token",
        });
        globalThis.fetch = async () => {
          if (++requests === 1) {
            started = Date.now();
            return discovery.promise;
          }
          if (requests === 2) return new Response(null, { status: 503 });
          await Bun.sleep(20);
          return metadata();
        };
        const { app } = await import("./app");
        const { database } = await import("./db");
        migrateDatabase(database);
        const request = (path, init) => app.handle(new Request("http://localhost:3000/api/" + path, init));
        const methods = async () => (await request("v1/sign-in-methods")).json();
        const signIn = async (provider) => (await request("auth/sign-in/social", {
          method: "POST",
          headers: { origin: "http://localhost:3000", "content-type": "application/json" },
          body: JSON.stringify({ provider }),
        })).status;
        const timeout = setTimeout(() => process.exit(1), 15_000);
        const google = await signIn("google");
        const passkey = await request("auth/passkey/generate-authenticate-options");
        const before = await methods();
        const signIns = () => Promise.all([signIn("oidc"), signIn("oidc")]);
        const initial = await signIns();
        const elapsed = Date.now() - started;
        const unavailable = await signIn("oidc");
        const failed = await methods();
        const retried = await signIns();
        discovery.resolve(metadata());
        await Bun.sleep(0);
        clearTimeout(timeout);
        console.log(JSON.stringify({ google, rpId: (await passkey.json()).rpId, before, initial, elapsed, unavailable, failed, retried, after: await methods(), requests }));
      `,
    ],
    {
      cwd: import.meta.dir,
      env: {
        DATABASE_PATH: ":memory:",
        GOOGLE_CLIENT_ID: "fixture",
        GOOGLE_CLIENT_SECRET: "fixture",
        OIDC_CLIENT_ID: "fixture",
        OIDC_ISSUER: "https://id.example.com",
      },
      stdout: "pipe",
    },
  );
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  const google = { id: "google", name: "Google" };
  const unavailable = { providers: [google], passkeyRpId: "localhost", oidcUnavailable: true };
  const { elapsed, ...result } = JSON.parse(output.trim().split("\n").pop()!);
  expect(elapsed).toBeGreaterThanOrEqual(9900);
  expect(elapsed).toBeLessThan(15_000);
  expect(result).toEqual({
    google: 200,
    rpId: "localhost",
    before: unavailable,
    failed: unavailable,
    initial: [404, 404],
    unavailable: 404,
    retried: [200, 200],
    requests: 3,
    after: { ...unavailable, providers: [google, { id: "oidc", name: "Single Sign-on" }], oidcUnavailable: false },
  });
}, 30_000);

test("advertises the configured passkey RP ID to signed-in users", async () => {
  const { cookie } = await createTestSession("alice@tax-tracker.local", "Alice");
  const response = await app.handle(new Request(new URL("/api/v1/me", oauthIssuer).href, { headers: { cookie } }));
  expect(await response.json()).toHaveProperty("passkeyRpId", "localhost");
});

test("enabling DCR does not throttle local OIDC sign-ins", async () => {
  const endpoint = new URL("/api/auth/sign-in/social", oauthIssuer);
  const signIn = () =>
    app.handle(
      new Request(endpoint.href, {
        method: "POST",
        headers: { "content-type": "application/json", origin: oauthIssuer },
        body: "{}",
      }),
    );
  await Promise.all([signIn(), signIn(), signIn()]);
  expect((await signIn()).status).toBe(400);
});

const httpsCallback = "https://mcp-client.example/callback";

function register(redirectUri: string, address: string, scope?: string) {
  return app.handle(
    new Request(new URL("/api/auth/oauth2/register", oauthIssuer).href, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": address },
      body: JSON.stringify({
        client_name: "MCP integration client",
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
        scope,
      }),
    }),
  );
}

async function checkRegistration(response: Response, scopes: string[]) {
  expect(response.status).toBe(201);
  const client = await response.json();
  if (!client || typeof client !== "object" || !("client_id" in client) || typeof client.client_id !== "string")
    throw new Error("Missing registered client ID");
  const { adapter } = await auth.$context;
  const stored = await adapter.findOne<{ scopes: string[] }>({
    model: "oauthClient",
    where: [{ field: "clientId", value: client.client_id }],
  });
  expect(client).toHaveProperty("scope", scopes.join(" "));
  expect(stored?.scopes).toEqual(scopes);
  return { clientId: client.client_id, metadata: client };
}

function authorize(clientId: string, scope: string) {
  const endpoint = new URL("/api/auth/oauth2/authorize", oauthIssuer);
  endpoint.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: httpsCallback,
    response_type: "code",
    resource: mcpResource,
    code_challenge_method: "S256",
    code_challenge: "a".repeat(43),
    scope,
    state: "test",
  }).toString();
  return app.handle(new Request(endpoint.href, { headers: { accept: "text/html" } }));
}

test("validates public DCR metadata and limits registrations across forwarded addresses", async () => {
  const loopbackCallback = "http://127.0.0.1:49152/callback";
  const explicitScopes = [mcpTaxReadScope, mcpTaxWriteScope, "offline_access"];
  const omitted = await register(httpsCallback, "192.0.2.1");
  const { clientId, metadata } = await checkRegistration(omitted, [mcpStatusScope, mcpTaxReadScope]);
  expect(metadata).toMatchObject({
    redirect_uris: [httpsCallback],
    grant_types: ["authorization_code"],
    token_endpoint_auth_method: "none",
  });
  const denials = await Promise.all([mcpTaxWriteScope, "offline_access"].map((scope) => authorize(clientId, scope)));
  for (const denied of denials) {
    expect(denied.headers.get("location")).toContain("error=invalid_scope");
  }

  const explicit = await register(loopbackCallback, "192.0.2.2", explicitScopes.join(" "));
  const { metadata: explicitMetadata } = await checkRegistration(explicit, [mcpStatusScope, ...explicitScopes]);
  expect(explicitMetadata).toHaveProperty("redirect_uris", [loopbackCallback]);

  const unsafeRedirects = [
    "http://mcp-client.example/callback",
    "https://mcp-client.example/callback#fragment",
    "javascript:alert(1)",
  ];
  const unsafeRegistrations = await Promise.all(
    unsafeRedirects.map((redirect, index) => register(redirect, `192.0.2.${index + 3}`)),
  );
  for (const unsafe of unsafeRegistrations) {
    expect(unsafe.status).toBe(400);
    expect(unsafe.headers.has("location")).toBe(false);
  }

  const limited = await register(httpsCallback, "192.0.2.6");
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("x-retry-after"))).toBeGreaterThan(0);
});

// WHY: public registrations share a five-per-minute in-memory bucket per API process.
test("allows offline consent for refresh-capable DCR clients with omitted or read-only scope", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
        import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
        import { migrateDatabase } from "@tax-tracker/shared/db";
        import { createSession } from "./test-support";
        import { app } from "./app";
        import { auth, mcpResource, oauthIssuer } from "./auth";
        import { database } from "./db";

        migrateDatabase(database);
        const { adapter } = await auth.$context;
        const { cookie } = await createSession("mcp@tax-tracker.local", "DCR test");
        const redirectUri = "https://mcp-client.example/callback";
        const expectedScopes = [mcpStatusScope, mcpTaxReadScope, "offline_access"];
        const results = [];

        for (const requestedScope of [undefined, mcpTaxReadScope]) {
          const registration = await app.handle(
            new Request(new URL("/api/auth/oauth2/register", oauthIssuer).href, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                client_name: "MCP refresh client",
                redirect_uris: [redirectUri],
                token_endpoint_auth_method: "none",
                grant_types: ["authorization_code", "refresh_token"],
                scope: requestedScope,
              }),
            }),
          );
          const client = await registration.json();
          const stored = await adapter.findOne({
            model: "oauthClient",
            where: [{ field: "clientId", value: client.client_id }],
          });
          const authorize = (scope) => {
            const endpoint = new URL("/api/auth/oauth2/authorize", oauthIssuer);
            endpoint.search = new URLSearchParams({
              client_id: client.client_id,
              redirect_uri: redirectUri,
              response_type: "code",
              resource: mcpResource,
              code_challenge_method: "S256",
              code_challenge: "a".repeat(43),
              scope,
              state: "test",
            }).toString();
            return app.handle(new Request(endpoint.href, { headers: { accept: "text/html", cookie } }));
          };
          const consentLocation = new URL((await authorize(expectedScopes.join(" "))).headers.get("location") ?? "", oauthIssuer);
          const writeLocation = new URL((await authorize(mcpTaxWriteScope)).headers.get("location") ?? "", oauthIssuer);
          results.push({
            status: registration.status,
            responseScope: client.scope,
            storedScopes: stored?.scopes ?? null,
            consentPath: consentLocation.pathname,
            consentError: consentLocation.searchParams.get("error"),
            writeError: writeLocation.searchParams.get("error"),
          });
        }
        console.log(JSON.stringify(results));
      `,
    ],
    {
      cwd: import.meta.dir,
      env: { ...process.env, MCP_ALLOW_DCR: "true", DATABASE_PATH: ":memory:" },
      stdout: "pipe",
    },
  );
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  const expectedScopes = [mcpStatusScope, mcpTaxReadScope, "offline_access"];
  expect(JSON.parse(output)).toEqual(
    [0, 1].map(() => ({
      status: 201,
      responseScope: expectedScopes.join(" "),
      storedScopes: expectedScopes,
      consentPath: "/consent",
      consentError: null,
      writeError: "invalid_scope",
    })),
  );
});

test("disables DCR discovery and registration without disabling CIMD", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
        import { auth, oauthIssuer } from "./auth";
        const discover = await auth.handler(new Request(new URL("/.well-known/oauth-authorization-server", oauthIssuer)));
        const registration = await auth.handler(new Request(new URL("/api/auth/oauth2/register", oauthIssuer), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ redirect_uris: ["https://mcp-client.example/callback"] }),
        }));
        console.log(JSON.stringify({ metadata: await discover.json(), registrationStatus: registration.status }));
      `,
    ],
    {
      cwd: import.meta.dir,
      env: { ...process.env, MCP_ALLOW_DCR: "false", DATABASE_PATH: ":memory:" },
      stdout: "pipe",
    },
  );
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  const { metadata, registrationStatus } = JSON.parse(output);
  expect(metadata.client_id_metadata_document_supported).toBe(true);
  expect(metadata).not.toHaveProperty("registration_endpoint");
  expect(registrationStatus).toBe(403);
});

test("limits Apple to HTTPS domains, accepts its form POST and renews the client secret", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
        import { auth, getSignInMethods, oauthIssuer } from "./auth";
        const { socialProviders } = await auth.$context;
        const origin = "http://localhost:3000";
        const request = new Request(new URL("/api/auth/sign-in/social", origin), {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ provider: "apple" }),
        });
        const local = await getSignInMethods({ request });
        const signIn = await auth.handler(request);
        const callback = await auth.handler(new Request(new URL("/api/auth/callback/apple", oauthIssuer), {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            origin: "https://appleid.apple.com",
            cookie: "cf_clearance=1",
          },
          body: "code=code&state=state",
        }));
        const apple = socialProviders.find(({ id }) => id === "apple");
        const first = apple.options.clientSecret;
        const later = Date.now() + 2 * 60 * 60 * 1000;
        Date.now = () => later;
        const secret = apple.options.clientSecret;
        console.log(JSON.stringify({
          secret, renewed: secret !== first && JSON.parse(Buffer.from(secret.split(".")[1], "base64url")).exp > later / 1000,
          localProviders: local.providers, localStatus: signIn.status,
          location: callback.headers.get("location"),
        }));
      `,
    ],
    {
      cwd: import.meta.dir,
      env: {
        DATABASE_PATH: ":memory:",
        WEB_ORIGIN: "https://tax.example.com",
        EXTRA_WEB_ORIGINS: "http://localhost:3000",
        APPLE_CLIENT_ID: "de.example.web",
        APPLE_TEAM_ID: "TEAM",
        APPLE_KEY_ID: "KEY",
        APPLE_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
      },
      stdout: "pipe",
    },
  );
  const { secret, renewed, location, localProviders, localStatus } = JSON.parse(
    await new Response(child.stdout).text(),
  );
  expect(localProviders).toEqual([]);
  expect(localStatus).toBe(400);
  expect(renewed).toBe(true);
  expect(location).toEndWith("/api/auth/callback/apple?code=code&state=state");

  const [header, claims, signature] = secret.split(".");
  const key = { key: publicKey, dsaEncoding: "ieee-p1363" } as const;
  expect(verify("sha256", Buffer.from(`${header}.${claims}`), key, Buffer.from(signature, "base64url"))).toBe(true);
  expect([header, claims].map((part) => JSON.parse(Buffer.from(part, "base64url").toString()))).toMatchObject([
    { alg: "ES256", kid: "KEY" },
    { iss: "TEAM", sub: "de.example.web", aud: "https://appleid.apple.com" },
  ]);
});

describe("email allowlist", () => {
  test("rejects users whose email is not verified", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "alice@tax-tracker.local", name: "Alice", emailVerified: false },
      { method: "oauth" },
    );

    expect(created).toBeNull();
    expect(await internalAdapter.findUserByEmail("alice@tax-tracker.local")).toBeNull();
  });

  test("creates users whose verified email is allowed, ignoring case", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "Alice@Tax-Tracker.local", name: "Alice", emailVerified: true },
      { method: "oauth" },
    );

    expect(created?.email).toBe("alice@tax-tracker.local");
  });

  test("rejects users whose email is not allowed", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "mallory@tax-tracker.local", name: "Mallory", emailVerified: true },
      { method: "oauth" },
    );

    expect(created).toBeNull();
    expect(await internalAdapter.findUserByEmail("mallory@tax-tracker.local")).toBeNull();
  });

  test("rejects sessions for existing users that are no longer allowed", async () => {
    const { internalAdapter } = await auth.$context;
    database
      .insert(user)
      .values({ id: "removed", name: "Removed", email: "removed@tax-tracker.local", emailVerified: true })
      .run();

    const session = await internalAdapter.createSession("removed");

    expect(session).toBeNull();
  });

  test("rejects sessions for existing users with unverified email", async () => {
    const { internalAdapter } = await auth.$context;
    const { user: alice } = await createTestSession("alice@tax-tracker.local", "Alice");
    await internalAdapter.updateUser(alice.id, { emailVerified: false });
    expect(await internalAdapter.createSession(alice.id)).toBeNull();
  });
});

test("stores a session without the client IP address", async () => {
  const context = await auth.$context;
  const member = await context.internalAdapter.createUser(
    { email: "mcp@tax-tracker.local", name: "Session test", emailVerified: true },
    { method: "oauth" },
  );
  if (!member) throw new Error("Missing allowed test user");

  try {
    const createSession = createAuthEndpoint({ method: "POST" }, (ctx) =>
      ctx.context.internalAdapter.createSession(member.id),
    );
    const session = await createSession({
      context,
      headers: new Headers({ "x-forwarded-for": "192.0.2.1", "user-agent": "Auth test" }),
    });
    if (!session) throw new Error("Missing session");

    const stored = await database.query.session.findFirst({
      columns: { ipAddress: true, userAgent: true },
      where: (row, { eq }) => eq(row.id, session.id),
    });
    expect(stored).toEqual({ ipAddress: null, userAgent: "Auth test" });
  } finally {
    await context.internalAdapter.deleteUser(member.id);
  }
});
