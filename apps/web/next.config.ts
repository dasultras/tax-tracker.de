import { DOCUMENT_MAX_BYTES } from "@tax-tracker/shared/contracts/document";
import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {
  agentRules: false,
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  poweredByHeader: false,
  experimental: {
    proxyClientMaxBodySize: DOCUMENT_MAX_BYTES + 1024 * 1024,
  },
};

export default nextConfig;
