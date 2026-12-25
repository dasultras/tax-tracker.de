import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";
import { parseEnv } from "@tax-tracker/shared/env";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

const { API_URL, BETTER_AUTH_URL } = parseEnv(process.env);
export const mcpUrl = new URL("/mcp", BETTER_AUTH_URL).href;

export const api = treaty<App>(API_URL, {
  headers: async () => ({ cookie: (await cookies()).toString() }),
  parseDate: false,
});

export async function getSignInMethods() {
  const result = await api.api.v1["sign-in-methods"]
    .get({ fetch: { signal: AbortSignal.timeout(3000) } })
    .catch(() => null);
  return result?.data ?? { providers: null, passkeyRpId: null, oidcUnavailable: false };
}

export const getMe = cache(async () => {
  const { data: me, error } = await api.api.v1.me.get();
  if (error?.status === 401) redirect("/login");
  if (!me) throw new Error("Session check failed", { cause: error });
  return me;
});
