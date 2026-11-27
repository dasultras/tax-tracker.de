import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";
import { parseEnv } from "@tax-tracker/shared/env";
import { cookies } from "next/headers";

export const profileApi = treaty<App>(parseEnv(process.env).API_URL, {
  headers: async () => ({ cookie: (await cookies()).toString() }),
  parseDate: false,
}).api.v1.profile;
