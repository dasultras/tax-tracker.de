import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/auth-screen";
import { SignIn } from "@/components/auth/sign-in";

export const metadata: Metadata = { title: "Anmelden", robots: { index: false }, referrer: "no-referrer" };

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
        Melde dich mit dem Konto an, das für deine Tax-Tracker-Instanz freigegeben ist.
      </p>
      <SignIn error={typeof error === "string" ? error : undefined} callbackURL={callback} oauthQuery={oauthQuery} />
      <p className="mt-6 text-sm text-muted-foreground">
        Tax-Tracker speichert kein Passwort. Die Anmeldung läuft über den Identity Provider deiner Instanz.
      </p>
    </AuthScreen>
  );
}
