import type { Metadata } from "next";
import { LegalLinks } from "@/components/legal-links";
import { SignIn } from "@/components/auth/sign-in";
import { getSignInMethods } from "@/lib/api";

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
    <SignIn
      {...await getSignInMethods()}
      error={typeof error === "string" ? error : undefined}
      callbackURL={callback}
      oauthQuery={oauthQuery}
      animateError={!oauthQuery && params.signIn === "1"}
    >
      <LegalLinks />
    </SignIn>
  );
}
