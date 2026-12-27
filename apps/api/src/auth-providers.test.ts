import { describe, expect, spyOn, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { parseProviderEnv } from "@tax-tracker/shared/auth-env";
import { betterAuth } from "better-auth";
import { signJWT } from "better-auth/crypto";
import { socialProviderList } from "better-auth/social-providers";
import { readSignInProviders } from "./auth-providers";

const appleKey = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ format: "pem", type: "pkcs8" })
  .toString();
const apple = {
  WEB_ORIGIN: "https://tax.example.com",
  APPLE_CLIENT_ID: "de.example.web",
  APPLE_TEAM_ID: "TEAM",
  APPLE_KEY_ID: "KEY",
};
const oidc = { OIDC_CLIENT_ID: "oidc", OIDC_ISSUER: "https://id.example.com/" };
const cognito = {
  COGNITO_CLIENT_ID: "cognito",
  COGNITO_CLIENT_SECRET: "secret",
  COGNITO_DOMAIN: "login.example.com",
  COGNITO_USERPOOL_ID: "eu-west-1_example",
  COGNITO_REGION: "eu-west-1",
};

describe("verified email support", () => {
  const email = "alice@example.com";
  const profile = { sub: "123", name: "Alice", email, email_verified: true };
  const responses = {
    apple: [],
    cognito: [{ ...profile, email_verified: "true" }],
    discord: [{ id: "123", username: "Alice", email, verified: true, avatar: null, discriminator: "0" }],
    dropbox: [{ ...profile, name: { display_name: "Alice" } }],
    github: [{ id: 123, name: "Alice", email }, [{ email, primary: true, verified: true }]],
    google: [],
    huggingface: [profile],
    kakao: [{ id: 123, kakao_account: { email, is_email_valid: true, is_email_verified: true, name: "Alice" } }],
    linkedin: [profile],
    microsoft: [],
    paybin: [],
    paypal: [profile],
    polar: [{ ...profile, username: "Alice" }],
    salesforce: [profile],
    slack: [profile],
    twitch: [],
    twitter: [{ data: { id: "123", name: "Alice" } }, { data: { confirmed_email: email } }],
    vercel: [profile],
    zoom: [{ id: "123", display_name: "Alice", email, verified: 1 }],
  };
  const settings: Record<string, string> = { ...apple, ...cognito, APPLE_PRIVATE_KEY: appleKey };
  for (const id of socialProviderList) {
    settings[`${id.toUpperCase()}_CLIENT_ID`] = "fixture";
    settings[`${id.toUpperCase()}_CLIENT_SECRET`] = "fixture";
  }
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders } = readSignInProviders(settings);
  const skipped = log.mock.calls.length;
  const auth = betterAuth({ baseURL: "https://tax.example.com", socialProviders });

  test("covers every advertised adapter", () => {
    expect(skipped).toBe(socialProviderList.length - Object.keys(responses).length);
    expect(Object.keys(socialProviders).toSorted()).toEqual(Object.keys(responses).toSorted());
  });

  test.each(Object.entries(responses))("%s maps a confirmed address", async (id, replies) => {
    const provider = (await auth.$context).socialProviders.find((item) => item.id === id);
    using fetch = spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected profile request"));
    for (const reply of replies) fetch.mockResolvedValueOnce(Response.json(reply));
    const tokens = replies.length
      ? { accessToken: "fixture" }
      : { idToken: await signJWT({ ...profile, oid: "123", preferred_username: "Alice" }, "fixture") };
    const result = await provider?.getUserInfo(tokens);
    expect(result?.user).toMatchObject({ email, emailVerified: true });
  });
});

test.each([appleKey, appleKey.replaceAll("\n", "\\n"), appleKey.replace(/-----.+-----|\n/g, "")])(
  "accepts Apple keys with and without PEM formatting",
  (APPLE_PRIVATE_KEY) => {
    const { socialProviders } = readSignInProviders({ ...apple, APPLE_PRIVATE_KEY });
    expect(socialProviders.apple).toMatchObject({ clientId: apple.APPLE_CLIENT_ID });
  },
);

test.each(["http://tax.example.com", "https://localhost", "https://192.0.2.1", "https://[::1]"])(
  "warns and skips Apple on an unusable callback origin (%s)",
  (BETTER_AUTH_URL) => {
    using log = spyOn(console, "log").mockImplementation(() => {});
    const config = readSignInProviders({ ...apple, APPLE_PRIVATE_KEY: appleKey, BETTER_AUTH_URL });
    expect(config.socialProviders.apple).toBeUndefined();
    expect(log.mock.calls).toHaveLength(1);
    expect(log.mock.calls[0]?.[0]).toContain("BETTER_AUTH_URL");
  },
);

test("validates the Apple callback before registration and keeps its private key out of the config", () => {
  const source = { ...apple, APPLE_PRIVATE_KEY: appleKey };
  expect(parseProviderEnv({ ...source, WEB_ORIGIN: "http://localhost:3000" }, "apple")).toEqual({
    status: "invalid",
    invalidFields: ["WEB_ORIGIN"],
  });
  const result = parseProviderEnv(source, "apple");
  if (result.status !== "configured") throw new Error("Missing Apple configuration");
  expect(Object.keys(result.config).toSorted()).toEqual(["clientId", "clientSecret"]);
});

test("isolates invalid provider settings and never logs their values", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders, oidc: config } = readSignInProviders({
    ...apple,
    APPLE_PRIVATE_KEY: "hidden-invalid-key",
    ...oidc,
    OIDC_DISCOVERY_URL: "file:///hidden",
    COGNITO_CLIENT_ID: "hidden-id",
    COGNITO_CLIENT_SECRET: "hidden-secret",
    GITHUB_CLIENT_ID: "valid",
    GITHUB_CLIENT_SECRET: "hidden-secret",
  });
  expect(Object.keys(socialProviders)).toEqual(["github"]);
  expect(config).toBeUndefined();
  expect(log.mock.calls).toHaveLength(3);
  const warnings = JSON.stringify(log.mock.calls);
  expect(warnings).toContain("APPLE_PRIVATE_KEY");
  expect(warnings).toContain("OIDC_DISCOVERY_URL");
  expect(warnings).toContain("COGNITO_DOMAIN, COGNITO_REGION, COGNITO_USERPOOL_ID");
  expect(warnings).not.toContain("hidden");
});

test("only registers the identity provider in oidc mode, including for public clients", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders, oidc: config } = readSignInProviders({
    ...oidc,
    AUTH_ACCESS_MODE: "oidc",
    GITHUB_CLIENT_ID: "github",
    GITHUB_CLIENT_SECRET: "secret",
  });
  expect(socialProviders).toEqual({});
  expect(config?.discoveryUrl).toBe("https://id.example.com/.well-known/openid-configuration");
  expect(JSON.stringify(log.mock.calls)).toContain("AUTH_ACCESS_MODE");
});

test.each(["https://id.example.com/?tenant=abc", "https://id.example.com/#fragment"])(
  "rejects an OIDC issuer with query or fragment (%s)",
  (OIDC_ISSUER) => {
    using log = spyOn(console, "log").mockImplementation(() => {});
    expect(readSignInProviders({ ...oidc, AUTH_ACCESS_MODE: "oidc", OIDC_ISSUER }).oidc).toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).toContain("OIDC_ISSUER");
  },
);

test("reports incomplete settings for special providers without activating them", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders, oidc: config } = readSignInProviders({
    APPLE_KEY_ID: "hidden",
    COGNITO_REGION: "hidden",
    OIDC_CLIENT_SECRET: "hidden",
    TIKTOK_CLIENT_KEY: "hidden",
  });
  expect(socialProviders).toEqual({});
  expect(config).toBeUndefined();
  const warnings = JSON.stringify(log.mock.calls);
  expect(warnings).toContain("APPLE_CLIENT_ID, APPLE_PRIVATE_KEY, APPLE_TEAM_ID");
  expect(warnings).toContain("COGNITO_CLIENT_ID");
  expect(warnings).toContain("OIDC_CLIENT_ID, OIDC_ISSUER");
  expect(warnings).toContain("tiktok");
  expect(warnings).toContain("provider does not supply a verified email");
  expect(warnings).not.toContain("hidden");
});

test("passes Cognito options and an explicit OIDC discovery URL to Better Auth", () => {
  const config = readSignInProviders({
    ...cognito,
    OIDC_CLIENT_ID: " other ",
    OIDC_ISSUER: "unused",
    OIDC_DISCOVERY_URL: "https://id.example.com/discovery?tenant=example",
  });
  expect(config.socialProviders.cognito).toMatchObject({
    domain: "login.example.com",
    region: "eu-west-1",
    userPoolId: "eu-west-1_example",
  });
  expect(config.oidc).toMatchObject({
    clientId: "other",
    discoveryUrl: "https://id.example.com/discovery?tenant=example",
  });
});

test("uses real PayPal accounts and skips an invalid Cognito domain", () => {
  using log = spyOn(console, "log").mockImplementation(() => {});
  const { socialProviders } = readSignInProviders({
    PAYPAL_CLIENT_ID: "paypal",
    PAYPAL_CLIENT_SECRET: "secret",
    ...cognito,
    COGNITO_DOMAIN: "not a domain",
  });
  expect(socialProviders.paypal).toMatchObject({ environment: "live" });
  expect(socialProviders.cognito).toBeUndefined();
  expect(JSON.stringify(log.mock.calls)).toContain("COGNITO_DOMAIN");
});
