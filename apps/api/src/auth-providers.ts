import { createPrivateKey, sign, type KeyObject } from "node:crypto";
import type { Environment } from "@tax-tracker/shared/env";
import type { GenericOAuthConfig } from "better-auth/plugins";
import { socialProviderList, type SocialProviders } from "better-auth/social-providers";
import { logEvent } from "./logger";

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

// UPSTREAM: These Better Auth providers never set emailVerified by default.
const unverified = [
  "atlassian",
  "cloudflare",
  "figma",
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

type SpecialProvider = "apple" | "cognito" | "paypal";
type StandardProvider = Exclude<keyof SocialProviders, (typeof unverified)[number] | SpecialProvider>;
type ProviderConfig = Partial<Record<StandardProvider, { clientId: string; clientSecret: string }>> &
  Pick<SocialProviders, SpecialProvider>;

function isUnverified(id: string): id is (typeof unverified)[number] {
  return unverified.some((provider) => provider === id);
}

export function readSignInProviders(source: Record<string, string | undefined>, mode: Environment["AUTH_ACCESS_MODE"]) {
  const socialProviders: ProviderConfig = {};
  let oidc: GenericOAuthConfig | undefined;

  for (const id of [...socialProviderList, "oidc"] as const) {
    const prefix = id.toUpperCase();
    const read = (key: string) => source[`${prefix}_${key}`]?.trim() || "";
    const skip = (reason: string, field?: string) =>
      logEvent("warn", "sign_in_provider_skipped", { code: id, reason, field });
    const clientId = read("CLIENT_ID");
    const clientSecret = read("CLIENT_SECRET");
    const required = ["CLIENT_ID"];
    if (id === "apple") required.push("TEAM_ID", "KEY_ID", "PRIVATE_KEY");
    else if (id !== "oidc") required.push("CLIENT_SECRET");
    if (id === "cognito") required.push("DOMAIN", "REGION", "USERPOOL_ID");
    const optional: string[] = [];
    if (id === "oidc") optional.push("ISSUER", "DISCOVERY_URL");
    if (id === "tiktok") optional.push("CLIENT_KEY");
    if (!clientSecret && !required.some(read) && !optional.some(read)) continue;

    if (id !== "oidc" && mode === "oidc") {
      skip("requires allowlist", "AUTH_ACCESS_MODE");
      continue;
    }
    if (isUnverified(id)) {
      skip("provider does not supply a verified email");
      continue;
    }
    const missing = required.find((field) => !read(field));
    if (missing) {
      skip("missing", `${prefix}_${missing}`);
      continue;
    }

    if (id === "oidc") {
      const discovery = read("DISCOVERY_URL");
      const issuer = read("ISSUER");
      const url = URL.parse(discovery || issuer);
      if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        skip(issuer || discovery ? "invalid" : "missing", discovery ? "OIDC_DISCOVERY_URL" : "OIDC_ISSUER");
        continue;
      }
      oidc = {
        providerId: id,
        discoveryUrl: discovery || `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`,
        clientId,
        clientSecret: clientSecret || undefined,
        scopes: ["openid", "profile", "email"],
      };
      continue;
    }

    if (id === "apple") {
      const teamId = read("TEAM_ID");
      const keyId = read("KEY_ID");
      const key = read("PRIVATE_KEY").replace(/-----[^-]+-----|\\n|\s/g, "");
      let privateKey: KeyObject;
      try {
        privateKey = createPrivateKey({ key, encoding: "base64", format: "der", type: "pkcs8" });
        if (privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw new Error();
      } catch {
        skip("invalid", "APPLE_PRIVATE_KEY");
        continue;
      }
      socialProviders.apple = {
        clientId,
        // WHY: Apple secrets expire, so every token request signs a new one.
        get clientSecret() {
          return appleClientSecret(privateKey, clientId, teamId, keyId);
        },
        // WHY: Apple sends the name only once, even when the allowlist rejects that first sign-in.
        mapProfileToUser: ({ name, email }) => ({ name: name || email }),
      };
      continue;
    }

    if (id === "paypal") {
      // UPSTREAM: Better Auth defaults to sandbox accounts.
      socialProviders.paypal = { clientId, clientSecret, environment: "live" };
      continue;
    }
    if (id === "cognito") {
      const domain = read("DOMAIN");
      const region = read("REGION");
      const userPoolId = read("USERPOOL_ID");
      if (URL.parse(`https://${domain}`)?.hostname !== domain.toLowerCase()) {
        skip("invalid", "COGNITO_DOMAIN");
        continue;
      }
      socialProviders.cognito = { clientId, clientSecret, domain, region, userPoolId };
      continue;
    }
    socialProviders[id] = { clientId, clientSecret };
  }
  return { socialProviders, oidc };
}
