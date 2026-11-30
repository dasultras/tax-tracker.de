import { z } from "zod";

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
const keySchema = z
  .union([
    z
      .hex()
      .length(64)
      .transform((key) => Buffer.from(key, "hex")),
    z.base64().transform((key) => Buffer.from(key, "base64")),
  ])
  .refine((key) => key.length === 32, "must be 32 bytes encoded as hex or base64");

const envSchema = z
  .object({
    HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: portSchema.default(3001),
    ERIC_PORT: portSchema.default(3002),
    API_URL: httpUrlSchema.optional(),
    ERIC_URL: httpUrlSchema.optional(),
    WEB_ORIGIN: httpUrlSchema.default("http://localhost:3000"),
    DATABASE_PATH: z.string().min(1).optional(),
    BETTER_AUTH_SECRET: z.string().min(32).optional(),
    BETTER_AUTH_URL: httpUrlSchema.optional(),
    OIDC_ISSUER: httpUrlSchema.default("http://127.0.0.1:9090/dev-oidc"),
    OIDC_DISCOVERY_URL: httpUrlSchema.optional(),
    OIDC_CLIENT_ID: z.string().min(1).default("tax-tracker-dev"),
    OIDC_CLIENT_SECRET: z.string().min(1).optional(),
    AUTH_ACCESS_MODE: z.enum(["allowlist", "oidc"]).default("allowlist"),
    AUTH_ALLOWED_EMAILS: emailListSchema.default([]),
    MCP_ALLOW_DCR: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    DATA_KEY: keySchema.optional(),
    CERT_KEY: keySchema.optional(),
    S3_ENDPOINT: httpUrlSchema.optional(),
    S3_BUCKET: z.string().min(1).default("tax-tracker"),
    S3_REGION: z.string().min(1).default("garage"),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  })
  .transform((env) => ({
    ...env,
    API_URL: env.API_URL ?? `http://localhost:${env.API_PORT}`,
    ERIC_URL: env.ERIC_URL ?? `http://localhost:${env.ERIC_PORT}`,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL ?? env.WEB_ORIGIN,
    OIDC_DISCOVERY_URL:
      env.OIDC_DISCOVERY_URL ?? `${env.OIDC_ISSUER.replace(/\/+$/, "")}/.well-known/openid-configuration`,
  }));

export type Environment = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Environment {
  return envSchema.parse(source);
}
