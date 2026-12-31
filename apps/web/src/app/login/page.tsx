import type { Metadata } from "next";
import { LegalLinks } from "@/components/legal-links";
import { SignIn } from "@/components/auth/sign-in";
import { getSignInMethods } from "@/lib/api";
import { queryParams, type SearchParams } from "@/lib/query-params";

export const metadata: Metadata = { title: "Anmelden", robots: { index: false }, referrer: "no-referrer" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { error, callbackURL, ...params } = await searchParams;
  const callback =
    typeof callbackURL === "string" &&
    callbackURL.startsWith("/") &&
    !callbackURL.startsWith("//") &&
    !/[\\\s]/.test(callbackURL)
      ? callbackURL
      : "/app";
  const oauthQuery = typeof params.sig === "string" ? queryParams(params).toString() : "";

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
