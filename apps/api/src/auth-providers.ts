import { parseProviderEnv } from "@tax-tracker/shared/auth-env";
import { parseEnv } from "@tax-tracker/shared/env";
import type { GenericOAuthConfig } from "better-auth/plugins";
import { socialProviderList, type SocialProviders } from "better-auth/social-providers";
import { logEvent } from "./logger";

type Settings = Record<string, string | undefined>;

function skip(code: string, reason: string, field?: string): undefined {
  logEvent("warn", "sign_in_provider_skipped", { code, reason, field });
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

export function readSignInProviders(source: Settings, env = parseEnv(source)) {
  function read<T extends string>(id: T) {
    const result = parseProviderEnv(source, id);
    if (result.status === "unconfigured") return;
    if (id !== "oidc" && env.AUTH_ACCESS_MODE === "oidc") return skip(id, "requires allowlist", "AUTH_ACCESS_MODE");
    if (result.status === "invalid") return skip(id, "invalid", result.invalidFields.join(", "));
    return result.config;
  }

  const socialProviders: SocialProviders = {};
  socialProviderList.forEach((id) => {
    if (isUnverified(id)) {
      if (parseProviderEnv(source, id).status === "unconfigured") return;
      return skip(id, "provider does not supply a verified email");
    }

    if (id === "apple") {
      const apple = read(id);
      if (!apple) return;
      socialProviders.apple = apple;
      // WHY: Apple sends the name only once, even when the allowlist rejects that first sign-in.
      socialProviders.apple.mapProfileToUser = ({ name, email }) => ({ name: name || email });
      return;
    }
    if (id === "cognito") {
      const client = read(id);
      if (client) socialProviders.cognito = client;
      return;
    }
    const client = read(id);
    if (!client) return;
    // UPSTREAM: Better Auth defaults to sandbox accounts.
    if (id === "paypal") socialProviders.paypal = { ...client, environment: "live" };
    else socialProviders[id] = client;
  });

  const client = read("oidc");
  const oidc: GenericOAuthConfig | undefined = client && {
    ...client,
    providerId: "oidc",
    name: "Single Sign-on",
    scopes: ["openid", "profile", "email"],
  };
  return { socialProviders, oidc };
}
