import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { healthSchema } from "@tax-tracker/shared/contracts/health";
import { parseEnv } from "@tax-tracker/shared/env";
import { Elysia } from "elysia";
import { name, version } from "../package.json";
import { getHealth } from "./services/health";

export const mcp = new Elysia().post(
  "/mcp",
  async ({ request }) => {
    const env = parseEnv(process.env);
    const apiUrl = new URL(env.API_URL);
    const server = new McpServer({ name, version });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      enableDnsRebindingProtection: true,
      allowedHosts: [apiUrl.host],
      allowedOrigins: [apiUrl.origin, env.WEB_ORIGIN],
    });

    server.registerTool(
      "get_system_status",
      {
        description: "Check whether the Tax-Tracker API is running.",
        inputSchema: {},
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

    try {
      await server.connect(transport);
      return await transport.handleRequest(request);
    } finally {
      await server.close();
    }
  },
  { parse: "none" },
);
