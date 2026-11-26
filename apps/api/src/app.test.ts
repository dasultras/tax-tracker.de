import { describe, expect, test } from "bun:test";

import { parseEnv } from "@tax-tracker/shared/env";
import { app } from "./app";

const { API_URL } = parseEnv(process.env);

describe("HTTP API", () => {
  test.each(["/health", "/api/v1/health"])("GET %s reports liveness", async (path) => {
    const response = await app.handle(new Request(new URL(path, API_URL).href));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  test("GET /api/v1/me requires a session", async () => {
    const response = await app.handle(new Request(new URL("/api/v1/me", API_URL).href));

    expect(response.status).toBe(401);
  });

  test("unknown routes return 404", async () => {
    const response = await app.handle(new Request(new URL("/unknown", API_URL).href));

    expect(response.status).toBe(404);
  });
});
