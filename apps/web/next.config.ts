import { DOCUMENT_MAX_BYTES } from "@tax-tracker/shared/contracts/document";
import { parseEnv } from "@tax-tracker/shared/env";
import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const { WEB_ORIGINS } = parseEnv(process.env);

const nextConfig: NextConfig = {
  agentRules: false,
  allowedDevOrigins: WEB_ORIGINS.map((origin) => new URL(origin).hostname),
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  poweredByHeader: false,
  experimental: {
    proxyClientMaxBodySize: DOCUMENT_MAX_BYTES + 1024 * 1024,
  },
};

export default nextConfig;
