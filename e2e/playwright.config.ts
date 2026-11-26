import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testMatch: "*.e2e.ts",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: [
    {
      command: "bun mock-eric.ts",
      url: "http://127.0.0.1:3002/health",
      env: { ERIC_PORT: "3002" },
    },
    {
      command: "bun src/index.ts",
      cwd: "../apps/api",
      url: "http://127.0.0.1:3001/health",
      env: {
        DATABASE_PATH: ":memory:",
        AUTH_ALLOWED_EMAILS: "alice@tax-tracker.local",
        MCP_ALLOW_DCR: "true",
        OIDC_ISSUER: `http://127.0.0.1:${process.env.DEV_OIDC_PORT ?? "9090"}/dev-oidc`,
        DATA_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        ERIC_URL: "http://127.0.0.1:3002",
      },
    },
    {
      command: "bun run dev",
      cwd: "../apps/web",
      url: "http://localhost:3000/login",
      timeout: 120_000,
    },
  ],
});
