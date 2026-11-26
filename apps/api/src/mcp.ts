import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { healthSchema, mcpStatusScope } from "@tax-tracker/shared/contracts/health";
import { parseEnv } from "@tax-tracker/shared/env";
import { Elysia } from "elysia";
import { name, version } from "../package.json";
import { auth, isAllowedUser, mcpResource, oauthIssuer } from "./auth";
import { getHealth } from "./services/health";

const { API_URL, WEB_ORIGIN } = parseEnv(process.env);
const allowedOrigins = new Set([API_URL, WEB_ORIGIN, oauthIssuer].map((url) => new URL(url).origin));
const allowedHosts = new Set([...allowedOrigins].map((url) => new URL(url).host));

const handler = createMcpHandler(
  () => {
    const server = new McpServer({ name, version });
    server.registerTool(
      "get_system_status",
      {
        description: "Check whether the Tax-Tracker API is running.",
        outputSchema: healthSchema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async () => {
        const health = getHealth();
        return {
          content: [{ type: "text", text: JSON.stringify(health) }],
          structuredContent: health,
        };
      },
    );
    return server;
  },
  { legacy: "stateless" },
);

const protectedRequest = requireMcpAuth(
  auth,
  async (request, claims): Promise<Response> => {
    if (!claims.sub || !(await isAllowedUser(claims.sub))) {
      // WHY: The auth guard builds the RFC 9728 challenge for a token whose owner has lost access.
      return protectedRequest(new Request(request.url));
    }
    return handler.fetch(request);
  },
  { resource: mcpResource, issuer: oauthIssuer, requiredScopes: [mcpStatusScope] },
);

export const mcp = new Elysia().all(
  "/mcp",
  ({ request }) => {
    const host = request.headers.get("host") ?? new URL(request.url).host;
    const origin = request.headers.get("origin");
    if (!allowedHosts.has(host) || (origin !== null && !allowedOrigins.has(origin))) {
      return new Response(null, { status: 403 });
    }
    return protectedRequest(request);
  },
  { parse: "none" },
);
