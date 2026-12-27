import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

const documentStorage: Record<string, string> = process.env.TEST_S3
  ? { DOCUMENT_STORAGE: "s3", ...parseEnv(readFileSync(new URL("../dev/s3.env", import.meta.url), "utf8")) }
  : { DOCUMENTS_PATH: join(tmpdir(), "tax-tracker-e2e-documents") };
const live = process.env.ELSTER_LIVE === "1";
const captureMedia = !live && process.env.CAPTURE_PR_MEDIA === "1";
if (live && (!process.env.ERIC_HERSTELLER_ID || !process.env.ELSTER_TEST_PFX)) {
  throw new Error("ELSTER_LIVE requires ERIC_HERSTELLER_ID and ELSTER_TEST_PFX");
}
const apiPort = 3001;
const apiUrl = `http://127.0.0.1:${apiPort}`;
const liveTempDir = live ? mkdtempSync(join(tmpdir(), "tax-tracker-live-eric-")) : undefined;
if (liveTempDir) {
  // WHY: Playwright can kill the service before ERiC releases its temporary logs.
  process.once("exit", () => rmSync(liveTempDir, { recursive: true, force: true }));
}

export default defineConfig({
  testMatch: live ? "elster-live.e2e.ts" : "*.e2e.ts",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    locale: "de-DE",
    // WHY: Chromium formats native date inputs using the browser process locale.
    launchOptions: { env: { ...process.env, LANGUAGE: "de_DE" } },
    baseURL: "http://localhost:3000",
    // WHY: ELSTER returns transfer details even for synthetic declarations.
    trace: live ? "off" : "retain-on-failure",
    channel: captureMedia ? "chromium" : undefined,
    video: captureMedia ? "on" : "off",
  },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: [
    liveTempDir
      ? {
          command: "bun --no-env-file src/index.ts",
          cwd: "../apps/eric",
          url: "http://127.0.0.1:3002/health",
          env: {
            HOST: "127.0.0.1",
            ERIC_PORT: "3002",
            API_URL: apiUrl,
            CERT_KEY: randomBytes(32).toString("hex"),
            TMPDIR: liveTempDir,
            ERIC_TEST_ID_ERLAUBT: "true",
          },
          // WHY: the default SIGKILL skips closeEric, which deletes the temporary eric.log
          gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
        }
      : {
          command: "bun mock-eric.ts",
          url: "http://127.0.0.1:3002/health",
          env: { ERIC_PORT: "3002" },
        },
    {
      command: "bun mock-photon.ts",
      url: "http://127.0.0.1:3003/health",
      env: { PHOTON_PORT: "3003" },
    },
    {
      command: "bun --no-env-file src/index.ts",
      cwd: "../apps/api",
      url: `${apiUrl}/health`,
      env: {
        HOST: "127.0.0.1",
        API_PORT: String(apiPort),
        API_URL: apiUrl,
        DATABASE_PATH: ":memory:",
        AUTH_ALLOWED_EMAILS:
          "alice@tax-tracker.local,robin@tax-tracker.local,kim@tax-tracker.local,mika@tax-tracker.local",
        MCP_ALLOW_DCR: "true",
        GOOGLE_CLIENT_ID: "e2e.apps.googleusercontent.com",
        GOOGLE_CLIENT_SECRET: "e2e-google-secret",
        GITHUB_CLIENT_ID: "e2e-github",
        GITHUB_CLIENT_SECRET: "e2e-github-secret",
        OIDC_CLIENT_ID: "tax-tracker-dev",
        OIDC_ISSUER: `http://127.0.0.1:${process.env.DEV_OIDC_PORT ?? "9090"}/dev-oidc`,
        DATA_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        ERIC_URL: "http://127.0.0.1:3002",
        OPENPLZ_URL: "http://127.0.0.1:3003",
        PHOTON_URL: "http://127.0.0.1:3003",
        VALHALLA_URL: "http://127.0.0.1:3003/route",
        ERIC_HERSTELLER_ID: live ? (process.env.ERIC_HERSTELLER_ID ?? "") : "12345",
        ...documentStorage,
      },
    },
    {
      command:
        process.env.E2E_STANDALONE === "1"
          ? "HOSTNAME=127.0.0.1 node .next/standalone/apps/web/server.js"
          : "bun --no-env-file run dev",
      cwd: "../apps/web",
      url: "http://localhost:3000/login",
      timeout: 120_000,
      env: {
        API_URL: apiUrl,
        EXTRA_WEB_ORIGINS: "http://127.0.0.1:3000",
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
