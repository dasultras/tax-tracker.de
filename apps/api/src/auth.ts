import { parseEnv } from "@tax-tracker/shared/env";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { genericOAuth } from "better-auth/plugins";
import { Elysia } from "elysia";
import { database } from "./db";

const env = parseEnv(process.env);
const allowedEmails = new Set(env.AUTH_ALLOWED_EMAILS);

function isAllowedEmail(email: string): boolean {
  return allowedEmails.has(email.toLowerCase());
}

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(database, { provider: "sqlite" }),
  databaseHooks: {
    user: {
      create: {
        before: async (newUser) => isAllowedEmail(newUser.email),
      },
    },
    session: {
      create: {
        before: async (newSession) => {
          const owner = await database.query.user.findFirst({
            where: (user, { eq }) => eq(user.id, newSession.userId),
          });
          return owner !== undefined && isAllowedEmail(owner.email);
        },
      },
    },
  },
  plugins: [
    genericOAuth({
      config: [
        {
          providerId: "oidc",
          discoveryUrl: env.OIDC_DISCOVERY_URL,
          clientId: env.OIDC_CLIENT_ID,
          clientSecret: env.OIDC_CLIENT_SECRET,
          scopes: ["openid", "profile", "email"],
        },
      ],
    }),
  ],
});

export const authMacro = new Elysia({ name: "auth" }).macro({
  auth: {
    async resolve({ request: { headers }, status }) {
      const session = await auth.api.getSession({ headers });
      if (!session || !isAllowedEmail(session.user.email)) return status(401);

      return { user: session.user, session: session.session };
    },
  },
});
