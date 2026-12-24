import { describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { LEGAL_ENV_KEYS, parseEnv, parseLegalEnv } from "./env";

const appleKey = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ format: "pem", type: "pkcs8" })
  .toString();
const appleKeyLine = appleKey.replace(/-----.+-----|\n/g, "");
const google = { GOOGLE_CLIENT_ID: "google", GOOGLE_CLIENT_SECRET: "secret" };
const apple = {
  APPLE_CLIENT_ID: "de.example.web",
  APPLE_TEAM_ID: "TEAM",
  APPLE_KEY_ID: "KEY",
  APPLE_PRIVATE_KEY: appleKey,
};
const oidc = { OIDC_CLIENT_ID: "oidc", OIDC_ISSUER: "https://id.example.com/" };

describe("environment", () => {
  test("provides local development defaults", () => {
    const env = parseEnv({});

    expect(env.HOST).toBe("127.0.0.1");
    expect(env.API_URL).toBe(`http://localhost:${env.API_PORT}`);
    expect(env.ERIC_URL).toBe(`http://localhost:${env.ERIC_PORT}`);
    expect(env.DATABASE_PATH).toBeUndefined();
    expect(env.BETTER_AUTH_URL).toBe(env.WEB_ORIGIN);
    expect(env.SIGN_IN_PROVIDERS).toEqual([]);
    expect(env.PASSKEYS_ENABLED).toBe(true);
    expect(env.AUTH_ALLOWED_EMAILS).toEqual([]);
    expect(env.DOCUMENT_STORAGE).toBe("filesystem");
    expect(env.DOCUMENTS_PATH).toBeUndefined();
    expect(env.PUBLIC_HOMEPAGE).toBe(false);
    expect(env.LOG_LEVEL).toBe("info");
  });

  test("decodes 32-byte keys from hex or base64", () => {
    const key = Buffer.alloc(32, 7);
    const env = parseEnv({ DATA_KEY: key.toString("hex"), CERT_KEY: key.toString("base64") });

    expect(env.DATA_KEY).toEqual(key);
    expect(env.CERT_KEY).toEqual(key);
    expect(parseEnv({}).DATA_KEY).toBeUndefined();
  });

  test("enables DCR by default and supports explicit opt-out", () => {
    expect(parseEnv({}).MCP_ALLOW_DCR).toBe(true);
    expect(parseEnv({ MCP_ALLOW_DCR: "false" }).MCP_ALLOW_DCR).toBe(false);
  });

  test("treats empty certificate settings as unset for Compose passthrough", () => {
    const env = parseEnv({ CERT_KEY: "", ERIC_HERSTELLER_ID: "", LOG_LEVEL: "" });

    expect(env.CERT_KEY).toBeUndefined();
    expect(env.ERIC_HERSTELLER_ID).toBeUndefined();
    expect(env.LOG_LEVEL).toBe("info");
    expect(parseEnv({ ERIC_HERSTELLER_ID: "12345" }).ERIC_HERSTELLER_ID).toBe("12345");
    expect(parseEnv({ LOG_LEVEL: "debug" }).LOG_LEVEL).toBe("debug");
  });

  test("enables the configured sign-in providers", () => {
    expect(parseEnv({ ...google, ...apple, ...oidc })).toMatchObject({
      SIGN_IN_PROVIDERS: ["google", "apple", "oidc"],
      OIDC_DISCOVERY_URL: "https://id.example.com/.well-known/openid-configuration",
    });
    expect(parseEnv({ ...oidc, GOOGLE_CLIENT_ID: "", APPLE_CLIENT_ID: "" }).SIGN_IN_PROVIDERS).toEqual(["oidc"]);
  });

  test.each([appleKey, appleKey.replaceAll("\n", "\\n"), appleKeyLine])(
    "reads the Apple key with and without PEM formatting",
    (APPLE_PRIVATE_KEY) => {
      expect(parseEnv({ ...apple, APPLE_PRIVATE_KEY }).APPLE_PRIVATE_KEY).toBe(appleKeyLine);
    },
  );

  test("offers passkeys only with an allowlist on HTTPS or localhost", () => {
    expect(parseEnv({ WEB_ORIGIN: "https://tax.example.com" }).PASSKEYS_ENABLED).toBe(true);
    expect(parseEnv({ WEB_ORIGIN: "http://10.0.0.5:3000" }).PASSKEYS_ENABLED).toBe(false);
    expect(parseEnv({ AUTH_ACCESS_MODE: "oidc" }).PASSKEYS_ENABLED).toBe(false);
  });

  test("normalizes the email allowlist", () => {
    expect(parseEnv({ AUTH_ALLOWED_EMAILS: " Alice@Example.com, ,bob@example.com " }).AUTH_ALLOWED_EMAILS).toEqual([
      "alice@example.com",
      "bob@example.com",
    ]);
  });

  test("lists the primary and extra web origins", () => {
    expect(parseEnv({ EXTRA_WEB_ORIGINS: " http://10.0.0.5:3000/ , ,https://tunnel.example.com" }).WEB_ORIGINS).toEqual(
      ["http://localhost:3000", "http://10.0.0.5:3000", "https://tunnel.example.com"],
    );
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

  test("accepts S3 document storage with bucket and credentials", () => {
    const s3 = { S3_REGION: "auto", S3_BUCKET: "receipts", S3_ACCESS_KEY_ID: "key-id", S3_SECRET_ACCESS_KEY: "secret" };
    expect(parseEnv({ DOCUMENT_STORAGE: "s3", ...s3 })).toMatchObject({ DOCUMENT_STORAGE: "s3", ...s3 });
  });

  test.each([
    { ...google, GOOGLE_CLIENT_SECRET: "" },
    { ...apple, APPLE_KEY_ID: "" },
    { ...apple, APPLE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----" },
    { ...apple, APPLE_PRIVATE_KEY: "./AuthKey_KEY.p8" },
    { ...oidc, OIDC_ISSUER: "" },
    { ...google, AUTH_ACCESS_MODE: "oidc" },
    { ...apple, AUTH_ACCESS_MODE: "oidc" },
    { DOCUMENT_STORAGE: "paperless" },
    { DOCUMENT_STORAGE: "s3", S3_BUCKET: "receipts", S3_ACCESS_KEY_ID: "key-id", S3_SECRET_ACCESS_KEY: "secret" },
    { DOCUMENT_STORAGE: "s3", S3_REGION: "auto", S3_ACCESS_KEY_ID: "key-id", S3_SECRET_ACCESS_KEY: "secret" },
    { DOCUMENT_STORAGE: "s3", S3_REGION: "auto", S3_BUCKET: "receipts", S3_SECRET_ACCESS_KEY: "secret" },
    { DOCUMENT_STORAGE: "s3", S3_REGION: "auto", S3_BUCKET: "receipts", S3_ACCESS_KEY_ID: "key-id" },
    { DOCUMENTS_PATH: "" },
    { S3_ENDPOINT: "file:///tmp/s3" },
    { S3_BUCKET: "" },
    { S3_REGION: "" },
    { S3_ACCESS_KEY_ID: "" },
    { S3_SECRET_ACCESS_KEY: "" },
    { API_PORT: "0" },
    { API_PORT: "65536" },
    { ERIC_PORT: "not-a-port" },
    { API_URL: "file:///tmp/api" },
    { DATABASE_PATH: "" },
    { BETTER_AUTH_SECRET: "too-short" },
    { AUTH_ALLOWED_EMAILS: "alice@example.com,not-an-email" },
    { EXTRA_WEB_ORIGINS: "http://10.0.0.5:3000,file:///tmp" },
    { DATA_KEY: "ab".repeat(31) },
    { DATA_KEY: "zz".repeat(32) },
    { CERT_KEY: Buffer.alloc(31).toString("base64") },
    { CERT_KEY: Buffer.alloc(33).toString("base64") },
    { CERT_KEY: "not base64!" },
    { ERIC_HERSTELLER_ID: "1234" },
    { ERIC_HERSTELLER_ID: "123456" },
    { ERIC_HERSTELLER_ID: "1234a" },
    { LOG_LEVEL: "trace" },
  ])("rejects invalid configuration: %j", (source) => {
    expect(() => parseEnv(source)).toThrow();
  });
});

describe("legal environment", () => {
  const required = {
    LEGAL_NAME: "Erika Muster",
    LEGAL_STREET: "Musterstraße 1",
    LEGAL_POSTAL_CODE: "48143",
    LEGAL_CITY: "Münster",
    LEGAL_EMAIL: "kontakt@tax-tracker.example",
  };

  test.each([
    {},
    { OTHER_KEY: "value" },
    Object.fromEntries(LEGAL_ENV_KEYS.map((key) => [key, " \t\r\n "])),
    { LEGAL_CLOUDFLARE: " false ", LEGAL_NAME: " " },
  ])("recognizes an unconfigured environment: %j", (source) => {
    expect(parseLegalEnv(source)).toEqual({ status: "unconfigured" });
  });

  test("accepts required fields with defaults", () => {
    expect(parseLegalEnv({ ...required, LEGAL_COUNTRY: " ", LEGAL_PHONE: "", LEGAL_CLOUDFLARE: " " })).toEqual({
      status: "configured",
      config: {
        name: "Erika Muster",
        street: "Musterstraße 1",
        postalCode: "48143",
        city: "Münster",
        country: "Deutschland",
        email: "kontakt@tax-tracker.example",
        cloudflare: false,
      },
    });
  });

  test("trims configured values and normalizes a formatted phone number", () => {
    expect(
      parseLegalEnv({
        ...required,
        LEGAL_NAME: "  Erika Muster  ",
        LEGAL_COUNTRY: " Österreich ",
        LEGAL_EMAIL: " kontakt@tax-tracker.example ",
        LEGAL_PHONE: " +43 (1) / 234-56.78 ",
        LEGAL_HOSTER: " Beispiel-Hoster ",
        LEGAL_CLOUDFLARE: " true ",
        LEGAL_OIDC_PROVIDER: " Dev OIDC ",
      }),
    ).toEqual({
      status: "configured",
      config: {
        name: "Erika Muster",
        street: "Musterstraße 1",
        postalCode: "48143",
        city: "Münster",
        country: "Österreich",
        email: "kontakt@tax-tracker.example",
        phone: { display: "+43 (1) / 234-56.78", href: "+4312345678" },
        hoster: "Beispiel-Hoster",
        cloudflare: true,
        oidcProvider: "Dev OIDC",
      },
    });
  });

  test("strips the German trunk prefix (0) from tel: hrefs", () => {
    expect(parseLegalEnv({ ...required, LEGAL_PHONE: "+49 (0) 251 1234567" })).toMatchObject({
      status: "configured",
      config: { phone: { display: "+49 (0) 251 1234567", href: "+492511234567" } },
    });
  });

  test("reports the missing required fields when only an optional field is set", () => {
    expect(parseLegalEnv({ LEGAL_CLOUDFLARE: "true" })).toEqual({
      status: "invalid",
      invalidFields: ["LEGAL_CITY", "LEGAL_EMAIL", "LEGAL_NAME", "LEGAL_POSTAL_CODE", "LEGAL_STREET"],
    });
  });

  test("reports invalid field names once in sorted order", () => {
    expect(
      parseLegalEnv({
        ...required,
        LEGAL_EMAIL: "not-an-email",
        LEGAL_NAME: "Erika\nMuster",
        LEGAL_STREET: "Musterstraße 1\r",
        LEGAL_CITY: "Müns\t ter",
        LEGAL_PHONE: "+01 234-567",
        LEGAL_HOSTER: "Host\x00er",
        LEGAL_CLOUDFLARE: "yes",
        LEGAL_OIDC_PROVIDER: "Dev\x7fOIDC",
      }),
    ).toEqual({
      status: "invalid",
      invalidFields: [
        "LEGAL_CITY",
        "LEGAL_CLOUDFLARE",
        "LEGAL_EMAIL",
        "LEGAL_HOSTER",
        "LEGAL_NAME",
        "LEGAL_OIDC_PROVIDER",
        "LEGAL_PHONE",
        "LEGAL_STREET",
      ],
    });
  });

  test.each([
    ["LEGAL_NAME", "a".repeat(201)],
    ["LEGAL_STREET", "a".repeat(201)],
    ["LEGAL_POSTAL_CODE", "1".repeat(21)],
    ["LEGAL_CITY", "a".repeat(201)],
    ["LEGAL_COUNTRY", "a".repeat(101)],
    ["LEGAL_EMAIL", "\nkontakt@tax-tracker.example"],
    ["LEGAL_PHONE", "+49".padEnd(41, "-")],
    ["LEGAL_PHONE", "0251 1234567"],
    ["LEGAL_PHONE", "+123456"],
    ["LEGAL_PHONE", "+1234567890123456"],
    ["LEGAL_HOSTER", "a".repeat(201)],
    ["LEGAL_OIDC_PROVIDER", "a".repeat(201)],
  ])("rejects out-of-range or malformed %s values", (key, value) => {
    expect(parseLegalEnv({ ...required, [key]: value })).toEqual({ status: "invalid", invalidFields: [key] });
  });
});
