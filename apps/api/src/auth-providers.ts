import { sign, type KeyObject } from "node:crypto";
import { parseProviderEnv, providerFields, type Environment } from "@tax-tracker/shared/env";
import type { GenericOAuthConfig } from "better-auth/plugins";
import { socialProviderList, type SocialProviders } from "better-auth/social-providers";
import { logEvent } from "./logger";

type Settings = Record<string, string | undefined>;

function skip(code: string, reason: string, field?: string): undefined {
  logEvent("warn", "sign_in_provider_skipped", { code, reason, field });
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

type ProviderFields = (typeof providerFields)[keyof typeof providerFields];

export function readSignInProviders(source: Settings, mode: Environment["AUTH_ACCESS_MODE"]) {
  function read<T extends ProviderFields>(id: string, fields: T) {
    const result = parseProviderEnv(source, id, fields);
    if (result.status === "unconfigured") return;
    if (id !== "oidc" && mode === "oidc") return skip(id, "requires allowlist", "AUTH_ACCESS_MODE");
    if (result.status === "invalid") return skip(id, "invalid", result.invalidFields.join(", "));
    return result.config;
  }

  const socialProviders: SocialProviders = {};
  socialProviderList.forEach((id) => {
    if (id === "apple") {
      const apple = read(id, providerFields.apple);
      if (!apple) return;
      socialProviders.apple = {
        clientId: apple.CLIENT_ID,
        // WHY: Apple secrets expire, so every token request signs a new one.
        get clientSecret() {
          return appleClientSecret(apple.PRIVATE_KEY, apple.CLIENT_ID, apple.TEAM_ID, apple.KEY_ID);
        },
        // WHY: Apple sends the name only once, even when the allowlist rejects that first sign-in.
        mapProfileToUser: ({ name, email }) => ({ name: name || email }),
      };
      return;
    }

    if (id === "cognito") {
      const cognito = read(id, providerFields.cognito);
      if (!cognito) return;
      socialProviders.cognito = {
        clientId: cognito.CLIENT_ID,
        clientSecret: cognito.CLIENT_SECRET,
        domain: cognito.DOMAIN,
        region: cognito.REGION,
        userPoolId: cognito.USERPOOL_ID,
      };
      return;
    }

    if (isUnverified(id)) {
      const fields = id === "tiktok" ? providerFields.tiktok : providerFields.oauth;
      if (parseProviderEnv(source, id, fields).status === "unconfigured") return;
      return skip(id, "provider does not supply a verified email");
    }

    const client = read(id, providerFields.oauth);
    if (!client) return;
    const credentials = { clientId: client.CLIENT_ID, clientSecret: client.CLIENT_SECRET };
    // UPSTREAM: Better Auth defaults to sandbox accounts.
    if (id === "paypal") socialProviders.paypal = { ...credentials, environment: "live" };
    else socialProviders[id] = credentials;
  });

  const client = read("oidc", source.OIDC_DISCOVERY_URL?.trim() ? providerFields.discovery : providerFields.oidc);
  const oidc: GenericOAuthConfig | undefined = client && {
    providerId: "oidc",
    name: "Single Sign-on",
    discoveryUrl: "DISCOVERY_URL" in client ? client.DISCOVERY_URL : client.ISSUER,
    clientId: client.CLIENT_ID,
    clientSecret: client.CLIENT_SECRET,
    scopes: ["openid", "profile", "email"],
  };
  return { socialProviders, oidc };
}
