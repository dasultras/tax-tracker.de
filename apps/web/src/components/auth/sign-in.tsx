"use client";

import { LogIn } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

const NOT_ALLOWED =
  "Dein Konto ist für diese Instanz nicht freigegeben. Melde dich mit einer freigegebenen E-Mail-Adresse an.";

const ERRORS = new Map([
  ["unable_to_create_user", NOT_ALLOWED],
  ["unable_to_create_session", NOT_ALLOWED],
  ["unreachable", "Der Anmeldedienst ist gerade nicht erreichbar. Versuch es gleich noch einmal."],
]);

export function SignIn({
  error,
  callbackURL,
  oauthQuery,
}: {
  error: string | undefined;
  callbackURL: string;
  oauthQuery: string;
}) {
  const [failure, setFailure] = useState(error);
  const [pending, startTransition] = useTransition();

  function signIn() {
    startTransition(async () => {
      const response = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "oidc",
          callbackURL,
          errorCallbackURL: oauthQuery
            ? `/login?${oauthQuery}`
            : callbackURL === "/app"
              ? "/login"
              : `/login?${new URLSearchParams({ callbackURL })}`,
          oauth_query: oauthQuery || undefined,
        }),
      }).catch(() => null);
      const body: { url?: string } | null = response?.ok ? await response.json() : null;
      if (body?.url) window.location.assign(body.url);
      else setFailure("unreachable");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {failure ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive-subtle px-4 py-3 text-sm font-medium text-destructive-strong"
        >
          {ERRORS.get(failure) ?? "Die Anmeldung hat nicht geklappt. Versuch es noch einmal."}
        </p>
      ) : null}
      <Button variant="accent" size="xl" className="w-full rounded-full" disabled={pending} onClick={signIn}>
        <LogIn aria-hidden="true" data-icon="inline-start" />
        {pending ? "Weiterleitung …" : "Mit Single Sign-on anmelden"}
      </Button>
    </div>
  );
}
