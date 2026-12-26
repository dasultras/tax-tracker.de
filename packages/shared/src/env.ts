import { createPrivateKey } from "node:crypto";
import { z } from "zod";

export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const portSchema = z.coerce.number().int().min(1).max(65535);
const httpUrlSchema = z.url({ protocol: /^https?$/ });
const emailListSchema = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.email()));
const originListSchema = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(httpUrlSchema.transform((url) => new URL(url).origin)));
const keySchema = z
  .union([
    z
      .hex()
      .length(64)
      .transform((key) => Buffer.from(key, "hex")),
    z.base64().transform((key) => Buffer.from(key, "base64")),
  ])
  .refine((key) => key.length === 32, "must be 32 bytes encoded as hex or base64");

// WHY: Compose passes unset variables as empty strings.
const emptyAsUnset = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const envSchema = z
  .object({
    HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: portSchema.default(3001),
    ERIC_PORT: portSchema.default(3002),
    LOG_LEVEL: z.preprocess((value) => (value === "" ? undefined : value), z.enum(LOG_LEVELS).default("info")),
    API_URL: httpUrlSchema.optional(),
    ERIC_URL: httpUrlSchema.optional(),
    OPENPLZ_URL: httpUrlSchema.default("https://openplzapi.org"),
    PHOTON_URL: httpUrlSchema.default("https://photon.komoot.io"),
    VALHALLA_URL: httpUrlSchema.default("https://valhalla1.openstreetmap.de/route"),
    WEB_ORIGIN: httpUrlSchema.default("http://localhost:3000"),
    EXTRA_WEB_ORIGINS: originListSchema.default([]),
    DATABASE_PATH: z.string().min(1).optional(),
    BETTER_AUTH_SECRET: z.string().min(32).optional(),
    BETTER_AUTH_URL: httpUrlSchema.optional(),
    AUTH_ACCESS_MODE: z.enum(["allowlist", "oidc"]).default("allowlist"),
    AUTH_ALLOWED_EMAILS: emailListSchema.default([]),
    MCP_ALLOW_DCR: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
    PUBLIC_HOMEPAGE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    DATA_KEY: keySchema.optional(),
    CERT_KEY: emptyAsUnset(keySchema),
    ERIC_HERSTELLER_ID: emptyAsUnset(z.string().regex(/^\d{5}$/)),
    DOCUMENT_STORAGE: z.enum(["filesystem", "s3"]).default("filesystem"),
    DOCUMENTS_PATH: z.string().min(1).optional(),
    S3_ENDPOINT: httpUrlSchema.optional(),
    S3_BUCKET: z.string().min(1).optional(),
    S3_REGION: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.DOCUMENT_STORAGE !== "s3") return;
    for (const key of ["S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "required when DOCUMENT_STORAGE=s3" });
    }
  })
  .transform((env) => {
    const authUrl = new URL(env.BETTER_AUTH_URL ?? env.WEB_ORIGIN);
    return {
      ...env,
      API_URL: env.API_URL ?? `http://localhost:${env.API_PORT}`,
      ERIC_URL: env.ERIC_URL ?? `http://localhost:${env.ERIC_PORT}`,
      WEB_ORIGINS: [env.WEB_ORIGIN, ...env.EXTRA_WEB_ORIGINS],
      BETTER_AUTH_URL: env.BETTER_AUTH_URL ?? env.WEB_ORIGIN,
      // WHY: a passkey bypasses the provider that controls access in oidc mode; browsers need HTTPS or localhost.
      PASSKEY_RP_ID:
        env.AUTH_ACCESS_MODE === "allowlist" && (authUrl.protocol === "https:" || authUrl.hostname === "localhost")
          ? authUrl.hostname
          : null,
    };
  });

export type Environment = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Environment {
  return envSchema.parse(source);
}

type EnvResult<T> =
  | { status: "unconfigured" }
  | { status: "configured"; config: T }
  | { status: "invalid"; invalidFields: readonly string[] };

function parseSettings<T extends z.ZodType>(
  schema: T,
  entries: readonly (readonly [string, string | undefined])[],
  prefix = "",
): EnvResult<z.output<T>> {
  if (!entries.length) return { status: "unconfigured" };
  const result = z.safeParse(schema, Object.fromEntries(entries));
  if (result.success) return { status: "configured", config: result.data };
  const fields = result.error.issues.map(({ path }) => prefix + String(path[0]));
  return { status: "invalid", invalidFields: [...new Set(fields)].toSorted() };
}

const credential = z.string().min(1);
const oauth = z.object({ CLIENT_ID: credential, CLIENT_SECRET: credential });
const optionalSecret = oauth.partial({ CLIENT_SECRET: true });
const oidcUrl = httpUrlSchema
  .transform((value) => new URL(value))
  .refine((url) => !url.username && !url.password && !url.href.includes("#"));

export const providerFields = {
  oauth,
  tiktok: oauth.extend({ CLIENT_KEY: credential.optional() }),
  cognito: oauth.extend({
    DOMAIN: credential.refine((domain) => URL.parse(`https://${domain}`)?.hostname === domain.toLowerCase()),
    REGION: credential,
    USERPOOL_ID: credential,
  }),
  apple: optionalSecret.extend({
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
  }),
  oidc: optionalSecret.extend({
    ISSUER: oidcUrl
      .refine((url) => !url.href.includes("?"))
      .transform((url) => {
        url.pathname = url.pathname.replace(/\/+$/, "") + "/.well-known/openid-configuration";
        return url.href;
      }),
  }),
  discovery: optionalSecret.extend({ DISCOVERY_URL: oidcUrl.transform((url) => url.href) }),
};

export function parseProviderEnv<T extends z.ZodObject>(
  source: Record<string, string | undefined>,
  id: string,
  fields: T,
): EnvResult<z.output<T>> {
  const prefix = id.toUpperCase() + "_";
  const entries = Object.keys(fields.shape)
    .map((key) => [key, source[prefix + key]?.trim()] as const)
    .filter(([, value]) => value);
  return parseSettings(fields, entries, prefix);
}

const singleLine = z
  .string()
  .refine((value) => !/[\p{ASCII}&&\p{Control}]/v.test(value))
  .trim()
  .min(1);
const legalLabel = singleLine.max(200);
const legalEnvFields = z.object({
  LEGAL_NAME: legalLabel,
  LEGAL_STREET: legalLabel,
  LEGAL_POSTAL_CODE: singleLine.max(20),
  LEGAL_CITY: legalLabel,
  LEGAL_COUNTRY: singleLine.max(100).default("Deutschland"),
  LEGAL_EMAIL: singleLine.pipe(z.email()),
  LEGAL_PHONE: singleLine
    .max(40)
    .transform((display) => ({ display, href: display.replace(/\(0\)|[ ()./-]/g, "") }))
    .refine(({ href }) => /^\+[1-9]\d{6,14}$/.test(href))
    .optional(),
  LEGAL_HOSTER: legalLabel.optional(),
  LEGAL_CLOUDFLARE: z
    .string()
    .trim()
    .pipe(z.enum(["true", "false"]))
    .transform((value) => value === "true")
    .default(false),
  LEGAL_OIDC_PROVIDER: legalLabel.optional(),
});

const legalEnvSchema = legalEnvFields.transform((env) => ({
  name: env.LEGAL_NAME,
  street: env.LEGAL_STREET,
  postalCode: env.LEGAL_POSTAL_CODE,
  city: env.LEGAL_CITY,
  country: env.LEGAL_COUNTRY,
  email: env.LEGAL_EMAIL,
  ...(env.LEGAL_PHONE && { phone: env.LEGAL_PHONE }),
  ...(env.LEGAL_HOSTER && { hoster: env.LEGAL_HOSTER }),
  cloudflare: env.LEGAL_CLOUDFLARE,
  ...(env.LEGAL_OIDC_PROVIDER && { oidcProvider: env.LEGAL_OIDC_PROVIDER }),
}));

export const LEGAL_ENV_KEYS = legalEnvFields.keyof().options;

export type LegalConfig = z.output<typeof legalEnvSchema>;

export type LegalEnvResult = EnvResult<LegalConfig>;

export function parseLegalEnv(source: Record<string, string | undefined>): LegalEnvResult {
  const entries = LEGAL_ENV_KEYS.map((key) => [key, source[key]] as const).filter(
    ([key, value]) => value?.trim() && !(key === "LEGAL_CLOUDFLARE" && value.trim() === "false"),
  );
  return parseSettings(legalEnvSchema, entries);
}
