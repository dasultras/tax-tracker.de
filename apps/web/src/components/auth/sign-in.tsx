"use client";

import { ArrowLeft, CircleAlert, CircleCheck, CircleX, Fingerprint, LogIn } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import type { getSignInMethods } from "@/lib/api";
import styles from "./sign-in.module.css";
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
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-[18px]">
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
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-4">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

const icons: Record<string, ReactNode> = {
  google: <GoogleIcon />,
  apple: <AppleIcon />,
  passkey: <Fingerprint aria-hidden="true" className="size-[18px]" />,
};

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

type Methods = Awaited<ReturnType<typeof getSignInMethods>> & { children: ReactNode };

function SignInSheet({
  providers,
  passkeys,
  children,
  failure,
  pending,
  onSelect,
  outcome,
}: Methods & {
  failure?: string;
  pending?: boolean;
  onSelect?: (method: string) => void;
  outcome?: "success" | "failure";
}) {
  const options = providers?.slice() ?? [];
  if (providers && passkeys) options.push({ id: "passkey", name: "Passkey" });
  const rows = Math.max(1, options.length);
  return (
    <div
      className={styles.scene}
      data-count={options.length}
      style={{ "--rows": rows, "--desktop-rows": Math.ceil(rows / 2) } as CSSProperties}
    >
      <TaxTrackerLogo size="xl" className="mb-7 md:mb-[38px]" />
      <div className={styles.tray}>
        <div className={styles.slot}>
          <div className={styles.paper}>
            <div className={styles.sheet}>
              <div className={styles.corners} aria-hidden="true">
                <i />
              </div>
              {providers?.length === 0 && (
                <p className="text-center text-muted-foreground">
                  Für diese Instanz ist noch kein Anmeldedienst eingerichtet.
                </p>
              )}
              {failure && (
                <p
                  role="alert"
                  className="mb-3 flex items-start gap-2.5 rounded-lg bg-destructive-subtle px-3.5 py-3 text-sm font-medium text-destructive-strong"
                >
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-[17px] shrink-0" />
                  {ERRORS.get(failure) ?? "Die Anmeldung hat nicht geklappt. Versuch es noch einmal."}
                </p>
              )}
              <div className="grid gap-x-[18px] gap-y-[15px] py-[5px] md:grid-cols-2 md:gap-y-[17px]">
                {options.map(({ id, name }) => (
                  <Button
                    key={id}
                    variant={id === "passkey" || (id === "oidc" && options.length === 1) ? "accent" : "outline"}
                    size="lg"
                    data-provider={id}
                    className="relative h-auto min-h-9 w-full gap-2 rounded-[7px] px-1 font-semibold whitespace-normal before:absolute before:inset-x-0 before:-inset-y-[5px] md:gap-2.5 md:last:odd:col-span-2"
                    aria-disabled={pending}
                    onClick={() => {
                      if (!pending) onSelect?.(id);
                    }}
                  >
                    {icons[id] ?? <LogIn aria-hidden="true" className="size-[18px]" />}
                    Mit {name} anmelden
                  </Button>
                ))}
              </div>
            </div>
          </div>
          {outcome && (
            <div className={styles.label}>
              {outcome === "success" ? (
                <>
                  <CircleCheck className="text-accent" />
                  Angemeldet
                </>
              ) : (
                <>
                  <CircleX className="text-destructive" />
                  Nicht geklappt
                </>
              )}
            </div>
          )}
        </div>
        <div className={styles.feeder} />
        <footer className="mt-[18px] flex flex-wrap items-center justify-center gap-x-3 text-sm font-medium text-muted-foreground md:mt-6 md:gap-x-6 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center max-md:[&_a]:text-[13px] max-md:[&_ul]:gap-x-3">
          <Link href="/" className="gap-1.5 rounded-sm hover:text-foreground">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Zur Startseite
          </Link>
          {children}
        </footer>
      </div>
    </div>
  );
}

function Outcome({ result, onFinish, ...methods }: Methods & { result: "success" | "failure"; onFinish: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get("signIn") === "1" && (result === "success" || !url.searchParams.has("sig"))) {
      url.searchParams.delete("signIn");
      // WHY: Next installs its history hooks in the parent effect. A synchronous replace is lost on router.refresh().
      queueMicrotask(() => history.replaceState(null, "", url));
    }
    const controller = new AbortController();
    for (const event of ["pointerdown", "click", "keydown", "wheel", "touchmove", "scroll", "pagehide"]) {
      window.addEventListener(event, onFinish, { capture: true, passive: true, signal: controller.signal });
    }
    if (!layer.current?.getAnimations().some((animation) => animation.playState !== "finished")) onFinish();
    return () => controller.abort();
  }, [onFinish, result]);
  return (
    <div
      ref={layer}
      data-outcome={result}
      className={styles.overlay}
      inert
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onFinish();
      }}
    >
      <SignInSheet {...methods} outcome={result} />
    </div>
  );
}

// WHY: Next restores the original search params on back navigation, only the address bar shows that the marker is gone.
function hasSignInMarker(): boolean {
  return typeof window === "undefined" || new URLSearchParams(location.search).get("signIn") === "1";
}

export function SignInSuccess(methods: Methods) {
  const [playing, setPlaying] = useState(hasSignInMarker);
  const status = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (playing && status.current && !status.current.textContent) status.current.textContent = "Angemeldet";
  }, [playing]);
  return (
    <>
      <span ref={status} className="sr-only" role="status" />
      {playing && <Outcome {...methods} result="success" onFinish={() => setPlaying(false)} />}
    </>
  );
}

export function SignIn({
  error,
  callbackURL,
  oauthQuery,
  animateError,
  ...methods
}: Methods & {
  error: string | undefined;
  callbackURL: string;
  oauthQuery: string;
  animateError: boolean;
}) {
  const [failure, setFailure] = useState(error);
  const [playing, setPlaying] = useState(() => Boolean(error && animateError) && hasSignInMarker());
  const [pending, startTransition] = useTransition();
  const successURL = oauthQuery
    ? callbackURL
    : callbackURL.replace(/^\/app(?=[?#]|$)\??/, (prefix) =>
        prefix.endsWith("?") ? "/app?signIn=1&" : "/app?signIn=1",
      );

  function fail(code: string) {
    setFailure(code);
    setPlaying(true);
  }

  function signIn(provider: string) {
    startTransition(async () => {
      try {
        const { url } = await post("/sign-in/social", {
          provider,
          callbackURL: successURL,
          errorCallbackURL: oauthQuery
            ? `/login?${oauthQuery}`
            : callbackURL === "/app"
              ? "/login?signIn=1"
              : `/login?${new URLSearchParams({ callbackURL, signIn: "1" })}`,
          oauth_query: oauthQuery || undefined,
        });
        if (!url) throw new Error();
        window.location.assign(url);
      } catch {
        fail("unreachable");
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
        window.location.assign(url ?? successURL);
      } catch (cause) {
        const unused = cause instanceof DOMException && cause.name === "NotAllowedError";
        fail(unused ? "passkey_unused" : (cause instanceof Error && cause.message) || "unreachable");
      }
    });
  }

  return (
    <main className={styles.login}>
      <h1 className="sr-only">Anmelden</h1>
      {playing && <Outcome {...methods} result="failure" onFinish={() => setPlaying(false)} />}
      <SignInSheet
        {...methods}
        failure={methods.providers ? failure : "unreachable"}
        pending={pending}
        onSelect={(option) => (option === "passkey" ? signInWithPasskey() : signIn(option))}
      />
    </main>
  );
}
