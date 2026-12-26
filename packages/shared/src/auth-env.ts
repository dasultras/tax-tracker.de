import { createPrivateKey, sign, type KeyObject } from "node:crypto";
import { z } from "zod";
import { httpUrlSchema, isHttpsDomain, parseSettings, type EnvResult } from "./env";

function appleClientSecret(privateKey: KeyObject, clientId: string, teamId: string, keyId: string): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const content = [
    { alg: "ES256", kid: keyId },
    {
      iss: teamId,
      iat: issuedAt,
      exp: issuedAt + 3600,
      aud: "https://appleid.apple.com",
      sub: clientId,
    },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  const signature = sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${content}.${signature.toString("base64url")}`;
}

const credential = z.string().min(1);
const oauth = z.object({ CLIENT_ID: credential, CLIENT_SECRET: credential });
const optionalSecret = oauth.partial({ CLIENT_SECRET: true });
const oidcUrl = httpUrlSchema
  .transform((value) => new URL(value))
  .refine((url) => !url.username && !url.password && !url.href.includes("#"));

const credentials = ({ CLIENT_ID, CLIENT_SECRET }: z.output<typeof oauth>) => ({
  clientId: CLIENT_ID,
  clientSecret: CLIENT_SECRET,
});

const social = oauth.transform(credentials);
const schemas = {
  tiktok: oauth.extend({ CLIENT_KEY: credential.optional() }).transform(credentials),
  cognito: oauth
    .extend({
      DOMAIN: credential.refine((domain) => URL.parse(`https://${domain}`)?.hostname === domain.toLowerCase()),
      REGION: credential,
      USERPOOL_ID: credential,
    })
    .transform((env) => ({
      ...credentials(env),
      domain: env.DOMAIN,
      region: env.REGION,
      userPoolId: env.USERPOOL_ID,
    })),
  apple: optionalSecret
    .extend({
      TEAM_ID: credential,
      KEY_ID: credential,
      PRIVATE_KEY: credential.transform((value, ctx) => {
        const key = value.replace(/-----[^-]+-----|\\n|\s/g, "");
        try {
          const privateKey = createPrivateKey({ key, encoding: "base64", format: "der", type: "pkcs8" });
          if (privateKey.asymmetricKeyDetails?.namedCurve === "prime256v1") return privateKey;
        } catch {}
        ctx.addIssue({ code: "custom", message: "Expected a P-256 private key" });
        return z.NEVER;
      }),
    })
    .transform((env) => ({
      clientId: env.CLIENT_ID,
      // WHY: Apple secrets expire, so every token request signs a new one.
      get clientSecret() {
        return appleClientSecret(env.PRIVATE_KEY, env.CLIENT_ID, env.TEAM_ID, env.KEY_ID);
      },
    })),
  oidc: optionalSecret
    .extend({
      ISSUER: oidcUrl
        .refine((url) => !url.href.includes("?"))
        .transform((url) => {
          url.pathname = url.pathname.replace(/\/+$/, "") + "/.well-known/openid-configuration";
          return url.href;
        }),
    })
    .transform((env) => ({
      clientId: env.CLIENT_ID,
      clientSecret: env.CLIENT_SECRET,
      discoveryUrl: env.ISSUER,
    })),
};

const discovery = optionalSecret.extend({ DISCOVERY_URL: oidcUrl }).transform((env) => ({
  clientId: env.CLIENT_ID,
  clientSecret: env.CLIENT_SECRET,
  discoveryUrl: env.DISCOVERY_URL.href,
}));

type Settings = Record<string, string | undefined>;
type Schemas = typeof schemas;

export function parseProviderEnv<T extends string>(
  source: Settings,
  id: T,
): EnvResult<z.output<T extends keyof Schemas ? Schemas[T] : typeof social>>;
export function parseProviderEnv(source: Settings, id: string) {
  const prefix = id.toUpperCase() + "_";
  const schema =
    id === "oidc" && source.OIDC_DISCOVERY_URL?.trim()
      ? discovery
      : Object.hasOwn(schemas, id)
        ? schemas[id as keyof Schemas]
        : social;
  const entries = Object.keys(schema.in.shape)
    .map((key) => [key, source[prefix + key]?.trim()] as const)
    .filter(([, value]) => value);
  const result = parseSettings(schema, entries, prefix);
  if (id === "apple" && result.status === "configured") {
    const field = source.BETTER_AUTH_URL ? "BETTER_AUTH_URL" : "WEB_ORIGIN";
    const url = URL.parse(source[field] ?? "");
    if (!url || !isHttpsDomain(url)) return { status: "invalid" as const, invalidFields: [field] };
  }
  return result;
}
