"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";

const noSubscription = () => () => undefined;

export function ConsentActions({ oauthQuery, scope }: { oauthQuery: string; scope: string }) {
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const disabled = !hydrated || pending;

  function decide(accept: boolean) {
    setFailed(false);
    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/oauth2/consent", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ accept, scope, oauth_query: oauthQuery }),
        });
        if (!response.ok) throw new Error();
        const body: { url: string } = await response.json();
        window.location.assign(body.url);
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div aria-busy={disabled} className="space-y-3">
      {failed && (
        <p role="alert" className="rounded-lg bg-destructive-subtle px-4 py-3 text-sm text-destructive-strong">
          Deine Entscheidung konnte nicht gespeichert werden. Starte die Verbindung in deiner Anwendung erneut.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="xl"
          className="flex-1 rounded-full"
          disabled={disabled}
          onClick={() => decide(false)}
        >
          Ablehnen
        </Button>
        <Button
          variant="accent"
          size="xl"
          className="flex-1 rounded-full"
          disabled={disabled}
          onClick={() => decide(true)}
        >
          Zugriff erlauben
        </Button>
      </div>
    </div>
  );
}
