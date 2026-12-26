import { setTimeout as delay } from "node:timers/promises";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import { isHttpsDomain, parseEnv } from "@tax-tracker/shared/env";
import { betterAuth, type AuthContext } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { genericOAuth, jwt } from "better-auth/plugins";
import { Elysia } from "elysia";
import { readSignInProviders } from "./auth-providers";
import { database } from "./db";
import { logEvent } from "./logger";

const env = parseEnv(process.env);
const { socialProviders, oidc } = readSignInProviders(process.env, env);
export const passkeyRpId = env.PASSKEY_RP_ID;
const allowedEmails = new Set(env.AUTH_ALLOWED_EMAILS);
const dynamicBaseURL = env.EXTRA_WEB_ORIGINS.length > 0;
const defaultClientScopes = [mcpStatusScope, mcpTaxReadScope];
const offlineAccessScope = "offline_access";
const additionalClientScopes = [mcpTaxWriteScope, offlineAccessScope];
const mcpScopes = [...defaultClientScopes, ...additionalClientScopes];
export const oauthIssuer = new URL(env.BETTER_AUTH_URL).origin;
export const mcpResource = new URL("/mcp", oauthIssuer).href;

let discovery: Promise<void> | undefined;

function discoverOidc(context: AuthContext) {
  if (!oidc || context.socialProviders.some(({ id }) => id === oidc.providerId)) return;
  if (discovery) return discovery;

  const plugin = genericOAuth({ config: [oidc] });
  // UPSTREAM: Generic OAuth init has no cancellation option. Ignore results after the deadline.
  const init = plugin.init({ ...context, socialProviders: [] });
  discovery = Promise.race([init, delay(10_000, undefined, { ref: false })])
    .then((result) => {
      const provider = result?.context.socialProviders[0];
      if (provider) context.socialProviders.push(provider);
      else logEvent("warn", "oidc_discovery_failed");
    })
    .catch(() => logEvent("warn", "oidc_discovery_failed"))
    .finally(() => {
      discovery = undefined;
    });
  return discovery;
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
  trustedOrigins: socialProviders.apple ? [...env.WEB_ORIGINS, "https://appleid.apple.com"] : env.WEB_ORIGINS,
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
  socialProviders,
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const provider = ctx.body?.provider ?? ctx.body?.providerId ?? ctx.query?.provider ?? ctx.params?.id;
      if (oidc && provider === oidc.providerId) await discoverOidc(ctx.context);
      if (provider === "apple" && dynamicBaseURL && !isHttpsDomain(new URL(ctx.context.baseURL))) {
        throw new APIError("BAD_REQUEST");
      }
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
    {
      id: "oidc",
      init(context) {
        // WHY: Waiting for discovery here also blocks other providers and passkeys.
        void discoverOidc(context);
      },
    },
    ...(passkeyRpId
      ? [
          passkey({
            rpID: passkeyRpId,
            rpName: "Tax-Tracker",
            // WHY: a passkey replaces the whole sign-in: found without an email address, unlocked by PIN or biometrics.
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
          }),
        ]
      : []),
  ],
});

export async function getSignInMethods({ request }: { request: Request }) {
  const { socialProviders: registered } = await auth.$context;
  const origin = URL.parse(request.headers.get("origin") ?? oauthIssuer);
  const providers = registered
    .filter(({ id }) => id !== "apple" || !dynamicBaseURL || (origin && isHttpsDomain(origin)))
    .map(({ id, name }) => ({ id, name }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const oidcUnavailable = !!oidc && !providers.some(({ id }) => id === oidc.providerId);
  return { providers, oidcUnavailable, passkeyRpId };
}

export const authMacro = new Elysia({ name: "auth" }).macro({
  auth: {
    async resolve({ request: { headers }, status }) {
      const session = await auth.api.getSession({ headers });
      if (!session || !isAllowedUserRecord(session.user)) return status(401);

      return { user: session.user, session: session.session };
    },
  },
});
