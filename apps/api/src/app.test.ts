import { describe, expect, test } from "bun:test";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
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

describe("MCP", () => {
  test("initializes over Streamable HTTP", async () => {
    const response = await app.handle(
      new Request(new URL("/mcp", API_URL).href, {
        method: "POST",
        headers: {
          host: new URL(API_URL).host,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: LATEST_PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: { tools: {} } },
    });
  });

  test("calls the same health service as the HTTP API", async () => {
    const response = await app.handle(
      new Request(new URL("/mcp", API_URL).href, {
        method: "POST",
        headers: {
          host: new URL(API_URL).host,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_system_status", arguments: {} },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: 2,
      result: { structuredContent: { status: "ok" } },
    });
  });

  test.each([
    { host: "untrusted.example", origin: API_URL },
    { host: new URL(API_URL).host, origin: "https://untrusted.example" },
  ])("rejects untrusted hosts and origins: %j", async ({ host, origin }) => {
    const response = await app.handle(
      new Request(new URL("/mcp", API_URL).href, {
        method: "POST",
        headers: { host, origin, "content-type": "application/json" },
        body: "{}",
      }),
    );

    expect(response.status).toBe(403);
  });
});
