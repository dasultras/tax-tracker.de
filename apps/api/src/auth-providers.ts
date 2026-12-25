import { createPrivateKey, sign, type KeyObject } from "node:crypto";
import type { Environment } from "@tax-tracker/shared/env";
import type { GenericOAuthConfig } from "better-auth/plugins";
import { socialProviderList, type SocialProviders } from "better-auth/social-providers";
import { logEvent } from "./logger";

type Settings = Record<string, string | undefined>;

function skip(code: string, reason: string, field?: string): undefined {
  logEvent("warn", "sign_in_provider_skipped", { code, reason, field });
}

function readOidc(source: Settings): GenericOAuthConfig | undefined {
  const clientId = source.OIDC_CLIENT_ID?.trim();
  const clientSecret = source.OIDC_CLIENT_SECRET?.trim();
  const discovery = source.OIDC_DISCOVERY_URL?.trim();
  const endpoint = discovery || source.OIDC_ISSUER?.trim();
  if (!clientId && !clientSecret && !endpoint) return;
  if (!clientId) return skip("oidc", "missing", "OIDC_CLIENT_ID");
  if (!endpoint) return skip("oidc", "missing", "OIDC_ISSUER");

  const url = URL.parse(endpoint);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    endpoint.includes("#") ||
    (!discovery && endpoint.includes("?"))
  ) {
    return skip("oidc", "invalid", discovery ? "OIDC_DISCOVERY_URL" : "OIDC_ISSUER");
  }
  if (!discovery) url.pathname = url.pathname.replace(/\/+$/, "") + "/.well-known/openid-configuration";
  return {
    providerId: "oidc",
    name: "Single Sign-on",
    discoveryUrl: url.href,
    clientId,
    clientSecret: clientSecret || undefined,
    scopes: ["openid", "profile", "email"],
  };
}

function appleClientSecret(privateKey: KeyObject, clientId: string, teamId: string, keyId: string): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const content = [
    { alg: "ES256", kid: keyId },
    {
      iss: teamId,
      iat: issuedAt,
      exp: issuedAt + 3600,
      aud: "https://appleid.apple.com",
      sub: clientId,
    },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  const signature = sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${content}.${signature.toString("base64url")}`;
}

function readApple(source: Settings, clientId: string): SocialProviders["apple"] {
  const teamId = source.APPLE_TEAM_ID?.trim();
  const keyId = source.APPLE_KEY_ID?.trim();
  const key = source.APPLE_PRIVATE_KEY?.replace(/-----[^-]+-----|\\n|\s/g, "");
  if (!teamId) return skip("apple", "missing", "APPLE_TEAM_ID");
  if (!keyId) return skip("apple", "missing", "APPLE_KEY_ID");
  if (!key) return skip("apple", "missing", "APPLE_PRIVATE_KEY");
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey({ key, encoding: "base64", format: "der", type: "pkcs8" });
  } catch {
    return skip("apple", "invalid", "APPLE_PRIVATE_KEY");
  }
  if (privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1")
    return skip("apple", "invalid", "APPLE_PRIVATE_KEY");
  return {
    clientId,
    // WHY: Apple secrets expire, so every token request signs a new one.
    get clientSecret() {
      return appleClientSecret(privateKey, clientId, teamId, keyId);
    },
    // WHY: Apple sends the name only once, even when the allowlist rejects that first sign-in.
    mapProfileToUser: ({ name, email }) => ({ name: name || email }),
  };
}

// UPSTREAM: These adapters do not get a verified email from the provider's standard profile.
const unverified = [
  "atlassian",
  "cloudflare",
  "facebook",
  "figma",
  "gitlab",
  "kick",
  "line",
  "linear",
  "naver",
  "notion",
  "railway",
  "reddit",
  "roblox",
  "spotify",
  "tiktok",
  "vk",
  "wechat",
] as const satisfies readonly (keyof SocialProviders)[];

function isUnverified(id: string): id is (typeof unverified)[number] {
  return unverified.some((provider) => provider === id);
}

const extraFields: Partial<Record<keyof SocialProviders, string[]>> = {
  apple: ["TEAM_ID", "KEY_ID", "PRIVATE_KEY"],
  cognito: ["DOMAIN", "REGION", "USERPOOL_ID"],
  tiktok: ["CLIENT_KEY"],
};

export function readSignInProviders(source: Settings, mode: Environment["AUTH_ACCESS_MODE"]) {
  const socialProviders: SocialProviders = {};
  socialProviderList.forEach((id) => {
    const prefix = id.toUpperCase();
    const read = (field: string) => source[`${prefix}_${field}`]?.trim();
    const clientId = read("CLIENT_ID");
    const clientSecret = read("CLIENT_SECRET");
    if (!clientId && !clientSecret && !extraFields[id]?.some(read)) return;

    if (mode === "oidc") return skip(id, "requires allowlist", "AUTH_ACCESS_MODE");
    if (isUnverified(id)) return skip(id, "provider does not supply a verified email");
    if (!clientId) return skip(id, "missing", `${prefix}_CLIENT_ID`);

    if (id === "apple") {
      const apple = readApple(source, clientId);
      if (apple) socialProviders.apple = apple;
      return;
    }
    if (!clientSecret) return skip(id, "missing", `${prefix}_CLIENT_SECRET`);
    const credentials = { clientId, clientSecret };
    if (id === "cognito") {
      const domain = read("DOMAIN");
      const region = read("REGION");
      const userPoolId = read("USERPOOL_ID");
      if (!domain) return skip(id, "missing", "COGNITO_DOMAIN");
      if (!region) return skip(id, "missing", "COGNITO_REGION");
      if (!userPoolId) return skip(id, "missing", "COGNITO_USERPOOL_ID");
      if (URL.parse(`https://${domain}`)?.hostname !== domain.toLowerCase())
        return skip(id, "invalid", "COGNITO_DOMAIN");
      socialProviders.cognito = { ...credentials, domain, region, userPoolId };
    } else if (id === "paypal") {
      // UPSTREAM: Better Auth defaults to sandbox accounts.
      socialProviders.paypal = { ...credentials, environment: "live" };
    } else {
      socialProviders[id] = credentials;
    }
  });
  return { socialProviders, oidc: readOidc(source) };
}
