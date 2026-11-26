import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";


const nextConfig: NextConfig = {
  agentRules: false,
  allowedDevOrigins: ['192.168.178.106'],
  poweredByHeader: false,
};

export default nextConfig;
