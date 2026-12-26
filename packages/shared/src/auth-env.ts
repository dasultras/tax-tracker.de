import { createPrivateKey } from "node:crypto";
import { z } from "zod";
import { httpUrlSchema, parseSettings, type EnvResult } from "./env";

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
      teamId: env.TEAM_ID,
      keyId: env.KEY_ID,
      privateKey: env.PRIVATE_KEY,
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
  return parseSettings(schema, entries, prefix);
}
