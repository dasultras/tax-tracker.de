"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePasskeys } from "@/lib/use-passkeys";

async function post(path: string, body: object) {
  const response = await fetch(`/api/auth/passkey/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error();
}

export function PasskeyForm({ rpId }: { rpId: string }) {
  const router = useRouter();
  const supported = usePasskeys(rpId);
  const [name, setName] = useState("");
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();

  if (supported === null) return null;
  if (!supported)
    return (
      <p className="text-muted-foreground">Passkeys sind in diesem Browser unter dieser Adresse nicht verfügbar.</p>
    );

  function add() {
    setFailure(undefined);
    startTransition(async () => {
      try {
        const options = await fetch("/api/auth/passkey/generate-register-options");
        if (options.status === 403) {
          setFailure(
            "Deine Anmeldung ist älter als 24 Stunden. Melde dich ab und neu an, um einen Passkey einzurichten.",
          );
          return;
        }
        if (!options.ok) throw new Error();
        const response = await navigator.credentials.create({
          publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(await options.json()),
        });
        await post("verify-registration", { response, name: name.trim() || undefined });
        setName("");
        toast.success("Passkey eingerichtet.");
        router.refresh();
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "NotAllowedError") return;
        setFailure(
          cause instanceof DOMException && cause.name === "InvalidStateError"
            ? "Auf diesem Gerät ist bereits ein Passkey für dein Konto eingerichtet."
            : "Der Passkey konnte nicht eingerichtet werden. Versuch es erneut.",
        );
      }
    });
  }

  return (
    <form
      className="flex flex-col items-start gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <Label htmlFor="passkey-name">Name des Passkeys (optional)</Label>
      <Input
        id="passkey-name"
        className="h-11 max-w-sm"
        autoComplete="off"
        placeholder="z. B. Laptop"
        maxLength={80}
        value={name}
        onChange={(event) => setName(event.target.value)}
        disabled={pending}
      />
      <Button variant="accent" size="xl" type="submit" disabled={pending}>
        Passkey einrichten
      </Button>
      {failure ? (
        <p role="alert" className="text-sm font-medium text-destructive-strong">
          {failure}
        </p>
      ) : null}
    </form>
  );
}

export function PasskeyDeleteButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      try {
        await post("delete-passkey", { id });
        toast.success("Passkey gelöscht.");
      } catch {
        toast.error("Löschen fehlgeschlagen.");
      }
      router.refresh();
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="icon-lg" variant="ghost" aria-label={`${label} löschen`} disabled={pending}>
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="w-[calc(100%-2rem)]">
        <AlertDialogHeader>
          <AlertDialogTitle>Passkey löschen?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            Mit „{label}“ kannst du dich danach nicht mehr anmelden. Entferne den Passkey auch auf deinem Gerät.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel type="button">Abbrechen</AlertDialogCancel>
          <AlertDialogAction type="button" variant="destructive" onClick={remove}>
            Löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
