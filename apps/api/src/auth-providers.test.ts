import { expect, spyOn, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { readSignInProviders } from "./auth-providers";

const appleKey = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ format: "pem", type: "pkcs8" })
  .toString();
const apple = { APPLE_CLIENT_ID: "de.example.web", APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KEY" };
const oidc = { OIDC_CLIENT_ID: "oidc", OIDC_ISSUER: "https://id.example.com/" };
const cognito = {
  COGNITO_CLIENT_ID: "cognito",
  COGNITO_CLIENT_SECRET: "secret",
  COGNITO_DOMAIN: "login.example.com",
  COGNITO_USERPOOL_ID: "eu-west-1_example",
  COGNITO_REGION: "eu-west-1",
};

test.each([appleKey, appleKey.replaceAll("\n", "\\n"), appleKey.replace(/-----.+-----|\n/g, "")])(
  "accepts Apple keys with and without PEM formatting",
  (APPLE_PRIVATE_KEY) => {
    const { socialProviders } = readSignInProviders({ ...apple, APPLE_PRIVATE_KEY }, "allowlist");
    expect(socialProviders.apple).toMatchObject({ clientId: apple.APPLE_CLIENT_ID });
  },
);

test("isolates invalid provider settings and never logs their values", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders, oidc: config } = readSignInProviders(
    {
      ...apple,
      APPLE_PRIVATE_KEY: "hidden-invalid-key",
      ...oidc,
      OIDC_DISCOVERY_URL: "file:///hidden",
      COGNITO_CLIENT_ID: "hidden-id",
      COGNITO_CLIENT_SECRET: "hidden-secret",
      GITHUB_CLIENT_ID: "valid",
      GITHUB_CLIENT_SECRET: "hidden-secret",
    },
    "allowlist",
  );
  expect(Object.keys(socialProviders)).toEqual(["github"]);
  expect(config).toBeUndefined();
  const warnings = JSON.stringify(log.mock.calls);
  expect(warnings).toContain("APPLE_PRIVATE_KEY");
  expect(warnings).toContain("OIDC_DISCOVERY_URL");
  expect(warnings).toContain("COGNITO_DOMAIN");
  expect(warnings).not.toContain("hidden");
});

test("only registers the identity provider in oidc mode, including for public clients", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders, oidc: config } = readSignInProviders(
    { ...oidc, GITHUB_CLIENT_ID: "github", GITHUB_CLIENT_SECRET: "secret" },
    "oidc",
  );
  expect(socialProviders).toEqual({});
  expect(config?.discoveryUrl).toBe("https://id.example.com/.well-known/openid-configuration");
  expect(JSON.stringify(log.mock.calls)).toContain("AUTH_ACCESS_MODE");
});

test("passes Cognito options and an explicit OIDC discovery URL to Better Auth", () => {
  const config = readSignInProviders(
    {
      ...cognito,
      OIDC_CLIENT_ID: "other",
      OIDC_DISCOVERY_URL: "https://id.example.com/discovery",
    },
    "allowlist",
  );
  expect(config.socialProviders.cognito).toMatchObject({
    domain: "login.example.com",
    region: "eu-west-1",
    userPoolId: "eu-west-1_example",
  });
  expect(config.oidc?.discoveryUrl).toBe("https://id.example.com/discovery");
});

test("uses real PayPal accounts and skips an invalid Cognito domain", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders } = readSignInProviders(
    {
      PAYPAL_CLIENT_ID: "paypal",
      PAYPAL_CLIENT_SECRET: "secret",
      ...cognito,
      COGNITO_DOMAIN: "not a domain",
    },
    "allowlist",
  );
  expect(socialProviders.paypal).toMatchObject({ environment: "live" });
  expect(socialProviders.cognito).toBeUndefined();
  expect(JSON.stringify(log.mock.calls)).toContain("COGNITO_DOMAIN");
});
