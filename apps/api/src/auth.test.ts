import { describe, expect, test } from "bun:test";
import { generateKeyPairSync, verify } from "node:crypto";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import { createSession as createTestSession, useTestDatabase } from "./test-support";
import { user } from "@tax-tracker/shared/db/schema";
import { createAuthEndpoint } from "better-auth/api";
import { app } from "./app";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { database } from "./db";

useTestDatabase();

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

test("signs in with Apple using a signed client secret", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
        import { migrateDatabase } from "@tax-tracker/shared/db";
        import { app } from "./app";
        import { auth, oauthIssuer } from "./auth";
        import { database } from "./db";

        migrateDatabase(database);
        const { socialProviders } = await auth.$context;
        const post = (path, headers, body) =>
          app.handle(new Request(new URL("/api/auth" + path, oauthIssuer), { method: "POST", headers, body }));
        const signIn = await post(
          "/sign-in/social",
          { "content-type": "application/json", origin: oauthIssuer },
          JSON.stringify({ provider: "apple", callbackURL: "/app" }),
        );
        const callback = await post(
          "/callback/apple",
          { "content-type": "application/x-www-form-urlencoded", origin: "https://appleid.apple.com" },
          "code=code&state=state",
        );
        console.log(JSON.stringify({
          providers: socialProviders.map(({ id }) => id),
          secret: socialProviders[0].options.clientSecret,
          url: (await signIn.json()).url,
          callback: callback.headers.get("location"),
        }));
      `,
    ],
    {
      cwd: import.meta.dir,
      env: {
        ...process.env,
        DATABASE_PATH: ":memory:",
        AUTH_ACCESS_MODE: "allowlist",
        GOOGLE_CLIENT_ID: "",
        OIDC_CLIENT_ID: "",
        APPLE_CLIENT_ID: "de.example.web",
        APPLE_TEAM_ID: "TEAM",
        APPLE_KEY_ID: "KEY",
        APPLE_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
      },
      stdout: "pipe",
    },
  );
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  const { providers, secret, url, callback } = JSON.parse(output);
  expect(providers).toEqual(["apple"]);
  expect(new URL(url).searchParams.get("client_id")).toBe("de.example.web");
  expect(callback).toEndWith("/api/auth/callback/apple?code=code&state=state");

  const [header, claims, signature] = secret.split(".");
  const key = { key: publicKey, dsaEncoding: "ieee-p1363" } as const;
  expect(verify("sha256", Buffer.from(`${header}.${claims}`), key, Buffer.from(signature, "base64url"))).toBe(true);
  expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY" });
  expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
    iss: "TEAM",
    sub: "de.example.web",
    aud: "https://appleid.apple.com",
  });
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
