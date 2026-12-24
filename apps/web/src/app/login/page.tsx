import { parseEnv } from "@tax-tracker/shared/env";
import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/auth-screen";
import { SignIn } from "@/components/auth/sign-in";

export const metadata: Metadata = { title: "Anmelden", robots: { index: false }, referrer: "no-referrer" };

const { SIGN_IN_PROVIDERS, PASSKEYS_ENABLED } = parseEnv(process.env);

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { error, callbackURL, ...params } = await searchParams;
  const callback =
    typeof callbackURL === "string" &&
    callbackURL.startsWith("/") &&
    !callbackURL.startsWith("//") &&
    !/[\\\s]/.test(callbackURL)
      ? callbackURL
      : "/app";
  const query = new URLSearchParams();
  if (typeof params.sig === "string") {
    for (const [key, value] of Object.entries(params)) {
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item !== undefined) query.append(key, item);
      }
    }
  }
  const oauthQuery = query.toString();

  return (
    <AuthScreen title="Anmelden">
      <p className="mt-2 mb-8 text-muted-foreground">
        {SIGN_IN_PROVIDERS.length
          ? "Nutze ein Konto, das für diese Instanz freigegeben ist."
          : "Für diese Instanz ist noch kein Anmeldedienst eingerichtet."}
      </p>
      <SignIn
        providers={SIGN_IN_PROVIDERS}
        passkeys={PASSKEYS_ENABLED}
        error={typeof error === "string" ? error : undefined}
        callbackURL={callback}
        oauthQuery={oauthQuery}
      />
    </AuthScreen>
  );
}
