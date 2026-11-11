import { z } from "zod";

const portSchema = z.coerce.number().int().min(1).max(65535);
const httpUrlSchema = z.url({ protocol: /^https?$/ });

const envSchema = z
  .object({
    HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: portSchema.default(3001),
    ERIC_PORT: portSchema.default(3002),
    API_URL: httpUrlSchema.optional(),
    WEB_ORIGIN: httpUrlSchema.default("http://localhost:3000"),
    DATABASE_PATH: z.string().min(1).optional(),
  })
  .transform((env) => ({ ...env, API_URL: env.API_URL ?? `http://localhost:${env.API_PORT}` }));

export type Environment = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Environment {
  return envSchema.parse(source);
}
