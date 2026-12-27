"use client";

import { CERTIFICATE_MAX_BYTES, PIN_PATTERN } from "@tax-tracker/shared/contracts/certificate";
import { cn } from "cn";
import { FileKey2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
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
import { getBrowserApi } from "@/lib/api-client";

interface Errors {
  datei?: string;
  pin?: string;
}

export function errorMessage(value: unknown, fallback: string): string {
  // UPSTREAM: Eden returns a failed fetch as the original Error, whose message is not meant for users.
  return value &&
    typeof value === "object" &&
    !(value instanceof Error) &&
    "message" in value &&
    typeof value.message === "string"
    ? value.message
    : fallback;
}

export function CertificateUpload({ hasActive }: { hasActive: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);
  const router = useRouter();
  const [datei, setDatei] = useState<File | null>(null);
  const [pin, setPin] = useState("");
  const [label, setLabel] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!hasActive || expanded || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    triggerRef.current?.focus();
  }, [hasActive, expanded]);

  function closeUpload(focusTrigger = false) {
    restoreFocusRef.current = focusTrigger;
    setDatei(null);
    setLabel("");
    setPin("");
    setErrors({});
    setFailure(null);
    setExpanded(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const next: Errors = {};
    if (!datei || datei.size === 0 || datei.size > CERTIFICATE_MAX_BYTES)
      next.datei = "Wähle eine Zertifikatsdatei mit der Endung .pfx (höchstens 256 KiB) aus.";
    if (!PIN_PATTERN.test(pin)) next.pin = "Gib das Passwort ein, das du bei Mein ELSTER vergeben hast.";
    setErrors(next);
    setFailure(null);
    if (!datei || next.datei || next.pin) return;
    const transientPin = pin;
    setPin("");
    startTransition(async () => {
      try {
        const { data, error } = await getBrowserApi().api.v1.certificates.post({
          file: datei,
          pin: transientPin,
          ...(label.trim() ? { label } : {}),
        });
        if (!data) {
          setFailure(errorMessage(error?.value, "Das Zertifikat konnte nicht gespeichert werden."));
          return;
        }
        toast.success(`„${data.label}“ gespeichert.`);
        form.reset();
        closeUpload();
        router.refresh();
      } catch {
        setFailure("Das Zertifikat konnte nicht gespeichert werden. Versuch es erneut.");
      }
    });
  }

  if (hasActive && !expanded) {
    return (
      <Button
        ref={triggerRef}
        variant="outline"
        className="h-auto min-h-10 max-w-full self-start whitespace-normal"
        onClick={() => setExpanded(true)}
      >
        Weiteres Zertifikat hinzufügen
      </Button>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <h2 className="text-lg font-semibold">Zertifikat hochladen</h2>
      <fieldset disabled={pending} className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="zertifikat-datei">Zertifikatsdatei</Label>
          <label
            htmlFor="zertifikat-datei"
            className={cn(
              "flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed border-input p-4 transition-colors hover:bg-muted has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              errors.datei ? "border-destructive" : null,
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent">
              <FileKey2 aria-hidden="true" className="size-5" />
            </span>
            <span className="min-w-0">
              <span className={cn("block truncate font-medium", datei ? "font-mono text-sm" : null)}>
                {datei?.name ?? "Datei auswählen"}
              </span>
              <span className="block text-sm text-muted-foreground">.pfx oder .p12</span>
            </span>
            <input
              id="zertifikat-datei"
              type="file"
              accept=".pfx,.p12"
              aria-invalid={errors.datei !== undefined}
              aria-describedby={errors.datei ? "zertifikat-datei-fehler" : undefined}
              onChange={(event) => {
                setDatei(event.target.files?.[0] ?? null);
                setErrors((current) => ({ ...current, datei: undefined }));
              }}
              className="sr-only"
            />
          </label>
          {errors.datei ? (
            <p id="zertifikat-datei-fehler" role="alert" className="text-sm font-medium text-destructive-strong">
              {errors.datei}
            </p>
          ) : null}
        </div>

        <div className="flex max-w-sm flex-col gap-2">
          <Label htmlFor="zertifikat-label">Bezeichnung (optional)</Label>
          <Input
            id="zertifikat-label"
            value={label}
            maxLength={180}
            onChange={(event) => setLabel(event.target.value)}
            autoComplete="off"
            placeholder="Standard: Dateiname"
            className="h-11 text-base md:text-base"
          />
        </div>

        <div className="flex max-w-sm flex-col gap-2">
          <Label htmlFor="zertifikat-pin">Passwort des Zertifikats</Label>
          <Input
            id="zertifikat-pin"
            type="password"
            value={pin}
            onChange={(event) => {
              setPin(event.target.value);
              setErrors((current) => ({ ...current, pin: undefined }));
            }}
            autoComplete="off"
            aria-invalid={errors.pin !== undefined}
            aria-describedby={errors.pin ? "zertifikat-pin-fehler" : "zertifikat-pin-hilfe"}
            className="h-11 text-base md:text-base"
          />
          {errors.pin ? (
            <p id="zertifikat-pin-fehler" role="alert" className="text-sm font-medium text-destructive-strong">
              {errors.pin}
            </p>
          ) : (
            <p id="zertifikat-pin-hilfe" className="text-sm text-muted-foreground">
              Das Passwort prüft nur das Zertifikat und wird nicht gespeichert. Du brauchst es bei jedem Abruf und jeder
              Übermittlung.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="accent" size="xl">
              {pending ? "Zertifikat wird geprüft …" : "Zertifikat speichern"}
            </Button>
            {hasActive && (
              <Button type="button" variant="ghost" size="xl" onClick={() => closeUpload(true)}>
                Abbrechen
              </Button>
            )}
          </div>
          {failure ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {failure}
            </p>
          ) : null}
        </div>
      </fieldset>
    </form>
  );
}

export function CertificateDeleteButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const { error } = await getBrowserApi().api.v1.certificates({ id }).delete();
      if (error) toast.error(errorMessage(error.value, "Löschen fehlgeschlagen."));
      else toast.success("Zertifikat gelöscht.");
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
          <AlertDialogTitle>Zertifikat löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            „{label}“ wird endgültig entfernt. Für weitere Übermittlungen lädst du es erneut hoch.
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
