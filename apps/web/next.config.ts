import { parseEnv } from "@tax-tracker/shared/env";
import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const { API_URL } = parseEnv(process.env);

const nextConfig: NextConfig = {
  agentRules: false,
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  poweredByHeader: false,
  // WHY: auth cookies stay first-party and the browser never needs CORS.
  rewrites: async () =>
    ["/api/:path*", "/mcp", "/.well-known/:path*"].map((source) => ({ source, destination: `${API_URL}${source}` })),
};

export default nextConfig;
