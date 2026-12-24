"use client";

import type { SignInProvider } from "@tax-tracker/shared/env";
import { Fingerprint, LogIn } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

const NOT_ALLOWED =
  "Dein Konto ist für diese Instanz nicht freigegeben. Melde dich mit einer freigegebenen E-Mail-Adresse an.";

const ERRORS = new Map([
  ["unable_to_create_user", NOT_ALLOWED],
  ["unable_to_create_session", NOT_ALLOWED],
  ["unreachable", "Der Anmeldedienst ist gerade nicht erreichbar. Versuch es gleich noch einmal."],
  [
    "passkey_unused",
    "Es wurde kein Passkey verwendet. Hast du noch keinen, melde dich zuerst anders an und richte ihn im Kontomenü unter „Passkeys“ ein.",
  ],
  ["passkey_not_found", "Dieser Passkey gehört zu keinem Konto. Melde dich anders an und richte ihn neu ein."],
]);

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" data-icon="inline-start">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-icon="inline-start">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

const PROVIDERS = {
  google: { label: "Mit Google anmelden", icon: <GoogleIcon /> },
  apple: { label: "Mit Apple anmelden", icon: <AppleIcon /> },
  oidc: { label: "Mit Single Sign-on anmelden", icon: <LogIn aria-hidden="true" data-icon="inline-start" /> },
} satisfies Record<SignInProvider, unknown>;

async function post(path: string, body: object): Promise<{ url?: string }> {
  const response = await fetch(`/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result: { url?: string; code?: string } = await response.json();
  if (!response.ok) throw new Error(result.code?.toLowerCase());
  return result;
}

export function SignIn({
  providers,
  passkeys,
  error,
  callbackURL,
  oauthQuery,
}: {
  providers: SignInProvider[];
  passkeys: boolean;
  error: string | undefined;
  callbackURL: string;
  oauthQuery: string;
}) {
  const [failure, setFailure] = useState(error);
  const [pending, startTransition] = useTransition();

  function signIn(provider: SignInProvider) {
    startTransition(async () => {
      try {
        const { url } = await post("/sign-in/social", {
          provider,
          callbackURL,
          errorCallbackURL: oauthQuery
            ? `/login?${oauthQuery}`
            : callbackURL === "/app"
              ? "/login"
              : `/login?${new URLSearchParams({ callbackURL })}`,
          oauth_query: oauthQuery || undefined,
        });
        if (!url) throw new Error();
        window.location.assign(url);
      } catch {
        setFailure("unreachable");
      }
    });
  }

  function signInWithPasskey() {
    startTransition(async () => {
      try {
        const options = await fetch("/api/auth/passkey/generate-authenticate-options");
        if (!options.ok) throw new Error();
        const response = await navigator.credentials.get({
          publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(await options.json()),
        });
        // WHY: an MCP client's OAuth request continues at the returned URL.
        const { url } = await post("/passkey/verify-authentication", {
          response,
          oauth_query: oauthQuery || undefined,
        });
        window.location.assign(url ?? callbackURL);
      } catch (cause) {
        const unused = cause instanceof DOMException && cause.name === "NotAllowedError";
        setFailure(unused ? "passkey_unused" : (cause instanceof Error && cause.message) || "unreachable");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {failure ? (
        <p
          role="alert"
          className="mb-1 rounded-lg bg-destructive-subtle px-4 py-3 text-sm font-medium text-destructive-strong"
        >
          {ERRORS.get(failure) ?? "Die Anmeldung hat nicht geklappt. Versuch es noch einmal."}
        </p>
      ) : null}
      {providers.map((provider) => (
        <Button
          key={provider}
          variant="outline"
          size="xl"
          className="w-full rounded-full bg-card"
          disabled={pending}
          onClick={() => signIn(provider)}
        >
          {PROVIDERS[provider].icon}
          {PROVIDERS[provider].label}
        </Button>
      ))}
      {passkeys ? (
        <Button
          variant="outline"
          size="xl"
          className="w-full rounded-full bg-card"
          disabled={pending}
          onClick={signInWithPasskey}
        >
          <Fingerprint aria-hidden="true" data-icon="inline-start" />
          Mit Passkey anmelden
        </Button>
      ) : null}
    </div>
  );
}
