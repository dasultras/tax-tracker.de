import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";
import { parseEnv } from "@tax-tracker/shared/env";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

const { API_URL, BETTER_AUTH_URL, WEB_ORIGINS } = parseEnv(process.env);
export const mcpUrl = new URL("/mcp", BETTER_AUTH_URL).href;

export const api = treaty<App>(API_URL, {
  headers: async () => ({ cookie: (await cookies()).toString() }),
  parseDate: false,
});

export async function getSignInMethods() {
  const host = (await headers()).get("host");
  const origin = WEB_ORIGINS.find((url) => new URL(url).host === host);
  const result = await api.api.v1["sign-in-methods"]
    .get({ headers: { origin: origin ?? BETTER_AUTH_URL }, fetch: { signal: AbortSignal.timeout(3000) } })
    .catch(() => null);
  return result?.data ?? { providers: null, passkeyRpId: null, oidcUnavailable: false };
}

export const getMe = cache(async (callbackURL?: string) => {
  const { data: me, error } = await api.api.v1.me.get();
  if (error?.status === 401) redirect(callbackURL ? `/login?${new URLSearchParams({ callbackURL })}` : "/login");
  if (!me) throw new Error("Session check failed", { cause: error });
  return me;
});
