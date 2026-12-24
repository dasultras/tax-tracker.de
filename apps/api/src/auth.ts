import { sign, type KeyObject } from "node:crypto";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { getAuthenticatorName, passkey } from "@better-auth/passkey";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import { parseEnv } from "@tax-tracker/shared/env";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { genericOAuth, jwt } from "better-auth/plugins";
import { Elysia } from "elysia";
import { database } from "./db";

const env = parseEnv(process.env);
const { APPLE_PRIVATE_KEY } = env;
const allowedEmails = new Set(env.AUTH_ALLOWED_EMAILS);
const dynamicBaseURL = env.EXTRA_WEB_ORIGINS.length > 0;
const defaultClientScopes = [mcpStatusScope, mcpTaxReadScope];
const offlineAccessScope = "offline_access";
const additionalClientScopes = [mcpTaxWriteScope, offlineAccessScope];
const mcpScopes = [...defaultClientScopes, ...additionalClientScopes];
export const oauthIssuer = new URL(env.BETTER_AUTH_URL).origin;
export const mcpResource = new URL("/mcp", oauthIssuer).href;

function appleClientSecret(privateKey: KeyObject): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const content = [
    { alg: "ES256", kid: env.APPLE_KEY_ID },
    {
      iss: env.APPLE_TEAM_ID,
      iat: issuedAt,
      exp: issuedAt + 3600,
      aud: "https://appleid.apple.com",
      sub: env.APPLE_CLIENT_ID,
    },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  const signature = sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${content}.${signature.toString("base64url")}`;
}

function isAllowedEmail(email: string): boolean {
  return env.AUTH_ACCESS_MODE === "oidc" || allowedEmails.has(email.toLowerCase());
}

function isAllowedUserRecord(record: { email: string; emailVerified?: boolean | null } | null | undefined): boolean {
  return record != null && record.emailVerified === true && isAllowedEmail(record.email);
}

export async function isAllowedUser(userId: string): Promise<boolean> {
  const owner = await database.query.user.findFirst({
    columns: { email: true, emailVerified: true },
    where: (user, { eq }) => eq(user.id, userId),
  });
  return isAllowedUserRecord(owner);
}

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: dynamicBaseURL
    ? {
        allowedHosts: [env.BETTER_AUTH_URL, ...env.WEB_ORIGINS].map((url) => new URL(url).host),
        fallback: env.BETTER_AUTH_URL,
      }
    : env.BETTER_AUTH_URL,
  // WHY: Apple returns to the callback with a cross-site form POST.
  trustedOrigins: env.APPLE_CLIENT_ID ? [...env.WEB_ORIGINS, "https://appleid.apple.com"] : env.WEB_ORIGINS,
  advanced: {
    // WHY: the Next.js proxy forwards the browser host only as X-Forwarded-Host
    trustedProxyHeaders: dynamicBaseURL,
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
  },
  rateLimit: {
    enabled: env.MCP_ALLOW_DCR || undefined,
    // WHY: local OIDC sign-ins share a loopback address, even for independent browsers.
    customRules: process.env.NODE_ENV === "production" ? undefined : { "/sign-in/social": false },
  },
  disabledPaths: ["/token"],
  database: drizzleAdapter(database, { provider: "sqlite" }),
  socialProviders: {
    ...(env.GOOGLE_CLIENT_ID && {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    }),
    ...(env.APPLE_CLIENT_ID &&
      APPLE_PRIVATE_KEY && {
        apple: {
          clientId: env.APPLE_CLIENT_ID,
          // WHY: Apple secrets expire, so every token request signs a new one.
          get clientSecret() {
            return appleClientSecret(APPLE_PRIVATE_KEY);
          },
          // WHY: Apple sends the name only once, even when the allowlist rejects that first sign-in.
          mapProfileToUser: ({ name, email }) => ({ name: name || email }),
        },
      }),
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/oauth2/authorize" && ctx.path !== "/oauth2/consent" && ctx.path !== "/oauth2/public-client")
        return;
      const activeSession = await getSessionFromCtx(ctx);
      if (activeSession && !isAllowedUserRecord(activeSession.user)) throw new APIError("UNAUTHORIZED");
      if (ctx.path === "/oauth2/authorize" && !ctx.query?.scope?.trim()) {
        return { context: { query: { ...ctx.query, scope: defaultClientScopes.join(" ") } } };
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/oauth2/register") return;
      const client = ctx.context.returned;
      if (!client || typeof client !== "object" || !("client_id" in client) || typeof client.client_id !== "string")
        return;

      // UPSTREAM: Better Auth stores the entire allowed set even when a DCR client requests fewer scopes.
      const requested = typeof ctx.body.scope === "string" ? ctx.body.scope.trim() : "";
      const requestedScopes = requested ? requested.split(" ") : defaultClientScopes;
      const allowsRefresh =
        "grant_types" in client && Array.isArray(client.grant_types) && client.grant_types.includes("refresh_token");
      const scopes = mcpScopes.filter(
        (scope) =>
          scope === mcpStatusScope ||
          requestedScopes.includes(scope) ||
          (allowsRefresh && scope === offlineAccessScope),
      );
      const saved = await ctx.context.adapter.update({
        model: "oauthClient",
        where: [{ field: "clientId", value: client.client_id }],
        update: { scopes },
      });
      if (!saved) throw new APIError("INTERNAL_SERVER_ERROR");
      return ctx.json({ ...client, scope: scopes.join(" ") }, { status: 201 });
    }),
  },
  databaseHooks: {
    user: {
      create: {
        before: async (newUser) => isAllowedUserRecord(newUser),
      },
    },
    session: {
      create: {
        // WHY: keep Better Auth's in-memory rate limiter active without persisting client IPs in SQLite
        before: async (newSession) =>
          (await isAllowedUser(newSession.userId)) ? { data: { ipAddress: null } } : false,
      },
    },
  },
  plugins: [
    jwt({ jwt: { issuer: oauthIssuer }, disableSettingJwtHeader: true }),
    mcp({
      resource: mcpResource,
      scopes: mcpScopes,
      grantTypes: ["authorization_code", "refresh_token"],
      loginPage: "/login",
      consentPage: "/consent",
      refreshTokenReuseInterval: 0,
      allowDynamicClientRegistration: env.MCP_ALLOW_DCR,
      allowUnauthenticatedClientRegistration: env.MCP_ALLOW_DCR,
      clientRegistrationDefaultApplicationType: "infer",
      clientRegistrationDefaultScopes: defaultClientScopes,
      clientRegistrationAllowedScopes: additionalClientScopes,
      customTokenResponseFields({ user }) {
        if (!isAllowedUserRecord(user)) {
          throw new APIError("BAD_REQUEST", { error: "invalid_grant" });
        }
        return {};
      },
    }),
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    genericOAuth({
      config: env.OIDC_CLIENT_ID
        ? [
            {
              providerId: "oidc",
              discoveryUrl: env.OIDC_DISCOVERY_URL,
              clientId: env.OIDC_CLIENT_ID,
              clientSecret: env.OIDC_CLIENT_SECRET,
              scopes: ["openid", "profile", "email"],
            },
          ]
        : [],
    }),
    ...(env.PASSKEYS_ENABLED
      ? [
          passkey({
            rpID: new URL(env.BETTER_AUTH_URL).hostname,
            rpName: "Tax-Tracker",
            // WHY: a passkey replaces the whole sign-in: found without an email address, unlocked by PIN or biometrics.
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
            registration: {
              afterVerification: ({ verification }) => ({
                name: getAuthenticatorName(verification.registrationInfo?.aaguid),
              }),
            },
          }),
        ]
      : []),
  ],
});

export const authMacro = new Elysia({ name: "auth" }).macro({
  auth: {
    async resolve({ request: { headers }, status }) {
      const session = await auth.api.getSession({ headers });
      if (!session || !isAllowedUserRecord(session.user)) return status(401);

      return { user: session.user, session: session.session };
    },
  },
});
