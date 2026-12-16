import { beforeAll, describe, expect, test } from "bun:test";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { user } from "@tax-tracker/shared/db/schema";
import { createAuthEndpoint } from "better-auth/api";
import { app } from "./app";
import { auth, mcpResource, oauthIssuer } from "./auth";
import { database } from "./db";

beforeAll(() => migrateDatabase(database));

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

test("validates public DCR metadata and limits registrations across forwarded addresses", async () => {
  const endpoint = new URL("/api/auth/oauth2/register", oauthIssuer);
  const httpsCallback = "https://mcp-client.example/callback";
  const loopbackCallback = "http://127.0.0.1:49152/callback";
  const explicitScopes = [mcpTaxReadScope, mcpTaxWriteScope, "offline_access"];
  const register = (redirectUri: string, address: string, scope?: string) =>
    app.handle(
      new Request(endpoint.href, {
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
  const omitted = await register(httpsCallback, "192.0.2.1");
  expect(omitted.status).toBe(201);
  const defaultMetadata = await omitted.json();
  if (
    !defaultMetadata ||
    typeof defaultMetadata !== "object" ||
    !("client_id" in defaultMetadata) ||
    typeof defaultMetadata.client_id !== "string"
  ) {
    throw new Error("Missing registered client ID");
  }
  const clientId = defaultMetadata.client_id;
  expect(defaultMetadata).toMatchObject({
    redirect_uris: [httpsCallback],
    token_endpoint_auth_method: "none",
    scope: [mcpStatusScope, mcpTaxReadScope].join(" "),
  });
  const registered = await (
    await auth.$context
  ).adapter.findOne<{ scopes: string[] }>({
    model: "oauthClient",
    where: [{ field: "clientId", value: clientId }],
  });
  expect(registered?.scopes).toEqual([mcpStatusScope, mcpTaxReadScope]);
  const authorize = new URL("/api/auth/oauth2/authorize", oauthIssuer);
  authorize.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: httpsCallback,
    response_type: "code",
    resource: mcpResource,
    code_challenge_method: "S256",
    code_challenge: "a".repeat(43),
    scope: mcpTaxWriteScope,
    state: "test",
  }).toString();
  const denied = await app.handle(new Request(authorize.href, { headers: { accept: "text/html" } }));
  expect(denied.headers.get("location")).toContain("error=invalid_scope");

  const explicit = await register(loopbackCallback, "192.0.2.2", explicitScopes.join(" "));
  expect(explicit.status).toBe(201);
  const explicitMetadata = await explicit.json();
  expect(explicitMetadata).toHaveProperty("redirect_uris", [loopbackCallback]);
  expect(explicitMetadata).toHaveProperty("scope", [mcpStatusScope, ...explicitScopes].join(" "));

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
    const alice = await internalAdapter.findUserByEmail("alice@tax-tracker.local");
    if (!alice) throw new Error("Missing allowed test user");

    await internalAdapter.updateUser(alice.user.id, { emailVerified: false });
    try {
      const session = await internalAdapter.createSession(alice.user.id);
      expect(session).toBeNull();
    } finally {
      await internalAdapter.updateUser(alice.user.id, { emailVerified: true });
    }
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
