"use client";

import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";

let client: ReturnType<typeof treaty<App>> | undefined;

export function getBrowserApi(): ReturnType<typeof treaty<App>> {
  // WHY: browser calls go same-origin through proxy.ts so session cookies stay first-party.
  client ??= treaty<App>(window.location.origin, { fetch: { credentials: "same-origin" }, parseDate: false });
  return client;
}

export function hasMessage(value: unknown): value is { message: string } {
  return typeof value === "object" && value !== null && "message" in value && typeof value.message === "string";
}
