import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";
import { parseEnv } from "@tax-tracker/shared/env";

export const api = treaty<App>(parseEnv(process.env).API_URL);
