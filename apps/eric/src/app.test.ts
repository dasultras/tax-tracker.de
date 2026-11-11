import { expect, test } from "bun:test";
import { parseEnv } from "@tax-tracker/shared/env";
import { app } from "./app";

test("reports process liveness without loading the native SDK", async () => {
  const { API_URL } = parseEnv(process.env);
  const response = await app.handle(new Request(new URL("/health", API_URL).href));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", native: "not_initialized" });
});
