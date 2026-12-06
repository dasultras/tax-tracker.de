import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";
import { parseEnv } from "@tax-tracker/shared/env";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

export const api = treaty<App>(parseEnv(process.env).API_URL, {
  headers: async () => ({ cookie: (await cookies()).toString() }),
  parseDate: false,
});

export const getMe = cache(async () => {
  const { data: me, error } = await api.api.v1.me.get();
  if (error?.status === 401) redirect("/login");
  if (!me) throw new Error("Session check failed", { cause: error });
  return me;
});
