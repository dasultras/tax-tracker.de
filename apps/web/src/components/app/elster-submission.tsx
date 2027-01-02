"use client";

import {
  testTransmissionHint,
  USER_CONFIRMED_ERIC_CODE,
  type Certificate,
} from "@tax-tracker/shared/contracts/certificate";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { Download, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";
import { CertificateSelect } from "@/components/app/certificate-select";
import { documentContentHref } from "@/components/app/document-upload";
import type { Validation } from "@/components/app/erklaerung-view";
import { Surface, SurfaceTitle } from "@/components/app/screen";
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
import { getBrowserApi, hasMessage } from "@/lib/api-client";
import { timestampFormat } from "@/lib/timestamp";

type Transmission = NonNullable<Validation["transmission"]>;
type Mode = "sende_test" | "sende";

export function TransmissionReceipt({ transmission }: { transmission: Transmission }) {
  const { transferticket, telenummer, createdAt, protokollDocumentId, valid, meldungen } = transmission;
  return (
    <>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>Zeitpunkt</dt>
        <dd>
          <time dateTime={createdAt}>{timestampFormat.format(new Date(createdAt))}</time>
        </dd>
        {transferticket ? (
          <>
            <dt>Transferticket</dt>
            <dd className="font-mono wrap-anywhere">{transferticket}</dd>
          </>
        ) : null}
        {telenummer ? (
          <>
            <dt>Telenummer</dt>
            <dd className="font-mono wrap-anywhere">{telenummer}</dd>
          </>
        ) : null}
      </dl>
      {transmission.ericCode === USER_CONFIRMED_ERIC_CODE ? (
        <p>Du hast den Eingang bestätigt. Es gibt kein Transferticket und kein Übertragungsprotokoll.</p>
      ) : null}
      {!valid ? (
        <ul className="space-y-1">
          {[...new Set(meldungen.map(({ text }) => text))].map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
      {protokollDocumentId ? (
        <Button asChild variant="outline" size="lg">
          <a href={documentContentHref(protokollDocumentId)} download>
            <Download aria-hidden="true" />
            Übertragungsprotokoll (PDF)
          </a>
        </Button>
      ) : null}
    </>
  );
}

export function ElsterSubmission({
  jahr,
  certificates,
  eingabenSha256,
  testTransmission,
  summary,
  blocked: blockedReason,
  recheckBeforeSend,
}: {
  jahr: SupportedTaxYear;
  certificates: Certificate[];
  eingabenSha256: string;
  testTransmission: Validation["testTransmission"];
  summary: ReactNode;
  blocked: string | null;
  recheckBeforeSend: Validation["recheckBeforeSend"];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [now] = useState(Date.now);
  const active = certificates.filter(({ validUntil }) => Date.parse(validUntil) > now);
  const [certificateId, setCertificateId] = useState(active[0]?.id ?? "");
  const certificate = active.find(({ id }) => id === certificateId);
  const [requestedMode, setMode] = useState<Mode>("sende_test");
  const mode: Mode = certificate?.test ? "sende_test" : requestedMode;
  const blocked = blockedReason ?? (mode === "sende" ? recheckBeforeSend : null);
  const [pin, setPin] = useState("");
  const [result, setResult] = useState<Transmission | null>(null);
  const shown = result ?? testTransmission;

  function send() {
    const transientPin = pin;
    setPin("");
    startTransition(async () => {
      try {
        const { data, error } = await getBrowserApi()
          .api.v1.years({ jahr })
          .submit.post({ mode, certificateId, pin: transientPin, confirmed: true, eingabenSha256 });
        if (!data) {
          const value = error?.value;
          const message = hasMessage(value) ? value.message : null;
          // UPSTREAM: Eden wraps a failed fetch as 503 with the original Error, and the Next.js proxy answers a lost API connection with a plain 500.
          if (error && error.status >= 500 && (value instanceof Error || message === null)) throw error;
          toast.error(message ?? "Die Übermittlung konnte nicht abgeschlossen werden.");
          if (error?.status === 409 || error?.status === 502) router.refresh();
          return;
        }
        setResult(mode === "sende" ? data.submission : null);
        if (!data.valid) toast.error("ELSTER hat die Übermittlung nicht angenommen.");
        else if (mode === "sende") toast.success("Erklärung an ELSTER übermittelt.");
        else toast.success(testTransmissionHint(data.submission.stale));
        router.refresh();
      } catch {
        toast.error("Die App hat keine Bestätigung erhalten. Prüfe den Übermittlungsstatus.");
        router.refresh();
      }
    });
  }

  return (
    <Surface aria-labelledby="submission-heading">
      <SurfaceTitle id="submission-heading">An ELSTER übermitteln</SurfaceTitle>
      {!active.length ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Für die Übermittlung brauchst du ein gültiges{" "}
          <Link href="/app/zertifikate" className="text-foreground underline underline-offset-4">
            ELSTER-Zertifikat
          </Link>
          .
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <CertificateSelect
            id="submission-certificate"
            certificates={active}
            value={certificateId}
            onChange={setCertificateId}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Art der Übermittlung</legend>
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="radio"
                name="submission-mode"
                className="mt-0.5 size-4 accent-accent"
                checked={mode === "sende_test"}
                onChange={() => setMode("sende_test")}
              />
              <span>
                <span className="font-medium">Testübermittlung</span>
                <span className="block text-muted-foreground">
                  ELSTER prüft die Erklärung mit Testmerker, das Finanzamt bearbeitet sie nicht. Das Jahr bleibt
                  bearbeitbar.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="radio"
                name="submission-mode"
                className="mt-0.5 size-4 accent-accent"
                checked={mode === "sende"}
                disabled={certificate?.test}
                aria-describedby={certificate?.test ? "submission-test-only" : undefined}
                onChange={() => setMode("sende")}
              />
              <span>
                <span className="font-medium">Verbindlich an ELSTER senden</span>
                <span className="block text-muted-foreground">
                  Das Finanzamt erhält deine Erklärung. Danach ist das Jahr schreibgeschützt.
                </span>
                {certificate?.test ? (
                  <span id="submission-test-only" className="block text-foreground">
                    Mit einem Testzertifikat ist nur eine Testübermittlung möglich.
                  </span>
                ) : null}
              </span>
            </label>
          </fieldset>
          <AlertDialog
            onOpenChange={(open) => {
              if (!open) setPin("");
            }}
          >
            <AlertDialogTrigger asChild>
              <Button className="self-start" disabled={pending || blocked !== null || !certificate}>
                <Send aria-hidden="true" />
                {pending
                  ? "ELSTER übermittelt …"
                  : mode === "sende"
                    ? "Verbindlich senden …"
                    : "Testübermittlung starten …"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto">
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {mode === "sende" ? `Erklärung ${jahr} verbindlich senden?` : `Testübermittlung ${jahr} starten?`}
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="w-full">
                    <p>
                      {mode === "sende"
                        ? "Deine Erklärung geht an das Finanzamt. Danach kannst du die Angaben für dieses Jahr nicht mehr ändern."
                        : "ELSTER verarbeitet die Erklärung nur als Test. Das Finanzamt erhält nichts."}
                    </p>
                    {mode === "sende" ? (
                      <p className="mt-2">
                        Du forderst auch die elektronischen Bescheiddaten an, die den Bescheid selbst nicht ersetzen.
                      </p>
                    ) : null}
                    {summary}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="flex flex-col gap-2">
                <Label htmlFor="submission-pin">Passwort des Zertifikats</Label>
                <Input
                  id="submission-pin"
                  type="password"
                  autoComplete="off"
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                  className="h-11 text-base md:text-base"
                />
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Abbrechen</AlertDialogCancel>
                <AlertDialogAction type="button" disabled={!pin} onClick={send}>
                  {mode === "sende" ? "Verbindlich senden" : "Test senden"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
      {blocked ? <p className="mt-3 text-sm text-muted-foreground">{blocked}</p> : null}
      {shown ? (
        <div
          className={cn(
            "mt-4 space-y-3 rounded-lg p-4 text-sm",
            shown.valid && shown.mode === "sende"
              ? "bg-success-subtle text-success"
              : "bg-accent-subtle text-accent-subtle-foreground",
          )}
        >
          <p className="font-semibold">
            {!shown.valid
              ? "ELSTER hat die Übermittlung nicht angenommen"
              : shown.mode === "sende"
                ? "Erklärung übermittelt"
                : testTransmissionHint(shown.stale)}
          </p>
          <TransmissionReceipt transmission={shown} />
        </div>
      ) : null}
    </Surface>
  );
}
