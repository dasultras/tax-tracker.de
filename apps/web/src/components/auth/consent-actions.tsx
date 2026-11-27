"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

export function ConsentActions({ oauthQuery, scope }: { oauthQuery: string; scope: string }) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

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
    <div aria-busy={pending} className="space-y-3">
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
          disabled={pending}
          onClick={() => decide(false)}
        >
          Ablehnen
        </Button>
        <Button
          variant="accent"
          size="xl"
          className="flex-1 rounded-full"
          disabled={pending}
          onClick={() => decide(true)}
        >
          Zugriff erlauben
        </Button>
      </div>
    </div>
  );
}
