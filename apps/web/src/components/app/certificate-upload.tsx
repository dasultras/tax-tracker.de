"use client";

import { cn } from "cn";
import { FileKey2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Errors {
  datei?: string;
  pin?: string;
}

export function CertificateUpload() {
  const [datei, setDatei] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (datei === null) next.datei = "Wähle eine Zertifikatsdatei mit der Endung .pfx aus.";
    if (pin.trim() === "") next.pin = "Gib die PIN ein, die du bei Mein ELSTER vergeben hast.";
    setErrors(next);
    if (next.datei || next.pin) {
      setNotice(null);
      return;
    }
    setNotice(`„${datei}“ wurde nicht gespeichert. In der Demo verlassen Datei und PIN dein Gerät nicht.`);
    setDatei(null);
    setPin("");
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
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
              {datei ?? "Datei auswählen"}
            </span>
            <span className="block text-sm text-muted-foreground">Endung .pfx, wie von Mein ELSTER bereitgestellt</span>
          </span>
          <input
            id="zertifikat-datei"
            type="file"
            accept=".pfx,.p12"
            aria-invalid={errors.datei !== undefined}
            aria-describedby={errors.datei ? "zertifikat-datei-fehler" : undefined}
            onChange={(event) => {
              setDatei(event.target.files?.[0]?.name ?? null);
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
        <Label htmlFor="zertifikat-pin">PIN des Zertifikats</Label>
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
            Die PIN brauchst du bei jeder Übermittlung.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <Button type="submit" variant="accent" size="xl" className="self-start">
          Zertifikat speichern
        </Button>
        <p
          aria-live="polite"
          className={cn("rounded-lg bg-accent-subtle px-4 py-3 text-sm font-medium", notice ? null : "hidden")}
        >
          {notice}
        </p>
      </div>
    </form>
  );
}
