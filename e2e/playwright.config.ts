import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

const documentStorage: Record<string, string> = process.env.TEST_S3
  ? { DOCUMENT_STORAGE: "s3", ...parseEnv(readFileSync(new URL("../dev/s3.env", import.meta.url), "utf8")) }
  : { DOCUMENTS_PATH: join(tmpdir(), "tax-tracker-e2e-documents") };

export default defineConfig({
  testMatch: "*.e2e.ts",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    video: process.env.CAPTURE_PR_MEDIA === "1" ? "on" : "off",
  },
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
        ERIC_HERSTELLER_ID: "12345",
        ...documentStorage,
      },
    },
    {
      command: "bun run dev",
      cwd: "../apps/web",
      url: "http://localhost:3000/login",
      timeout: 120_000,
      env: {
        PUBLIC_HOMEPAGE: "true",
        LEGAL_NAME: "Erika Muster",
        LEGAL_STREET: "Musterstraße 1",
        LEGAL_POSTAL_CODE: "48143",
        LEGAL_CITY: "Münster",
        LEGAL_COUNTRY: "",
        LEGAL_EMAIL: "kontakt@tax-tracker.example",
        LEGAL_PHONE: "+49 251 1234567",
        LEGAL_HOSTER: "Beispiel-Hoster GmbH (Deutschland)",
        LEGAL_CLOUDFLARE: "true",
        LEGAL_OIDC_PROVIDER: "Dev OIDC",
      },
    },
  ],
});
