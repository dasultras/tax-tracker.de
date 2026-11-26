import { describe, expect, test } from "bun:test";
import { parseEnv } from "./env";

describe("environment", () => {
  test("provides local development defaults", () => {
    const env = parseEnv({});

    expect(env.HOST).toBe("127.0.0.1");
    expect(env.API_URL).toBe(`http://localhost:${env.API_PORT}`);
    expect(env.DATABASE_PATH).toBeUndefined();
    expect(env.BETTER_AUTH_URL).toBe(env.WEB_ORIGIN);
    expect(env.OIDC_DISCOVERY_URL).toBe(`${env.OIDC_ISSUER}/.well-known/openid-configuration`);
    expect(env.AUTH_ALLOWED_EMAILS).toEqual([]);
  });

  test("normalizes the email allowlist", () => {
    expect(parseEnv({ AUTH_ALLOWED_EMAILS: " Alice@Example.com, ,bob@example.com " }).AUTH_ALLOWED_EMAILS).toEqual([
      "alice@example.com",
      "bob@example.com",
    ]);
  });

  test("derives the API URL from a custom port", () => {
    expect(parseEnv({ API_PORT: "4100" }).API_URL).toBe("http://localhost:4100");
  });

  test.each(["http://localhost:4100", "http://127.0.0.1:4100"])("accepts local HTTP URLs: %s", (origin) => {
    expect(parseEnv({ API_URL: origin, WEB_ORIGIN: origin })).toMatchObject({
      API_URL: origin,
      WEB_ORIGIN: origin,
    });
  });

  test("accepts explicit deployment configuration", () => {
    expect(parseEnv({ API_URL: "https://api.example.com", DATABASE_PATH: "/data/tax.sqlite" })).toMatchObject({
      API_URL: "https://api.example.com",
      DATABASE_PATH: "/data/tax.sqlite",
    });
  });

  test.each([
    { API_PORT: "0" },
    { API_PORT: "65536" },
    { ERIC_PORT: "not-a-port" },
    { API_URL: "file:///tmp/api" },
    { DATABASE_PATH: "" },
    { BETTER_AUTH_SECRET: "too-short" },
    { AUTH_ALLOWED_EMAILS: "alice@example.com,not-an-email" },
  ])("rejects invalid configuration: %j", (source) => {
    expect(() => parseEnv(source)).toThrow();
  });
});
