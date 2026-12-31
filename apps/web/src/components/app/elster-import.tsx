"use client";

import type { Certificate } from "@tax-tracker/shared/contracts/certificate";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { CircleAlert, CircleCheck, ExternalLink, Landmark } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { CertificateSelect } from "@/components/app/certificate-select";
import { errorMessage } from "@/components/app/certificate-upload";
import { ElsterComparison } from "@/components/app/elster-comparison";
import { resolveMatches, type Answer } from "@/components/app/elster-matches";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getBrowserApi } from "@/lib/api-client";
import { plural } from "@/lib/format";

const edatenRoute = (jahr: SupportedTaxYear) => getBrowserApi().api.v1.years({ jahr }).edaten;
type Abruf = NonNullable<Awaited<ReturnType<ReturnType<typeof edatenRoute>["post"]>>["data"]>;
type Vorschau = Extract<Abruf, { status: "vorschau" }>;
export type Beleg = Vorschau["belege"][number];
export type Vorschlag = Exclude<Beleg, { status: "nicht_uebernehmbar" }>;
type Step =
  { name: "zugang" } | { name: "freischaltung" } | { name: "freigeschaltet" } | ({ name: "vorschau" } & Vorschau);

const NETWORK_ERROR = "Die App hat keine Antwort erhalten. Versuch es erneut.";

export function ElsterImport({
  jahr,
  certificates,
  locked,
}: {
  jahr: SupportedTaxYear;
  certificates: readonly Certificate[];
  locked: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [flowKey, setFlowKey] = useState(0);
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setFlowKey((key) => key + 1);
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" disabled={locked}>
          <Landmark aria-hidden="true" />
          Bescheinigungen abrufen
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        // WHY: On rapid reopen, Radix can remount the overlay after the still-mounted content.
        className="@container z-51 max-h-[calc(100dvh-2rem)] w-[calc(100vw-1rem)] max-w-[760px] gap-0 motion-reduce:animate-none [&_[data-slot=button]]:min-h-10 [&_[data-slot=dialog-close]]:size-10 [&_button]:transition-colors [&_button]:motion-reduce:transition-none"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="min-h-15 shrink-0 justify-center border-b py-2 pr-14 pl-3.5 @min-[480px]:pl-5">
          <DialogTitle className="text-base leading-tight font-bold tracking-tight text-balance @min-[480px]:text-lg @min-[480px]:tracking-[-0.01em]">
            Vorausgefüllte Steuererklärung {jahr}
          </DialogTitle>
        </DialogHeader>
        <ElsterImportFlow key={flowKey} jahr={jahr} certificates={certificates} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function ElsterImportFlow({
  jahr,
  certificates,
  onClose,
  onCancel = onClose,
}: {
  jahr: SupportedTaxYear;
  certificates: readonly Certificate[];
  onClose: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [now] = useState(Date.now);
  const active = certificates.filter(({ validUntil }) => Date.parse(validUntil) > now);
  const [certificateId, setCertificateId] = useState(active[0]?.id ?? "");
  const [pin, setPin] = useState("");
  const [step, setStep] = useState<Step>({ name: "zugang" });
  const [answers, setAnswers] = useState(new Map<string, Answer>());
  const [omitted, setOmitted] = useState(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function load() {
    setError(null);
    startTransition(async () => {
      try {
        const { data, error: failure } = await edatenRoute(jahr).post({ certificateId, pin });
        if (data?.status === "nicht_freigeschaltet") return setStep({ name: "freischaltung" });
        setPin("");
        if (!data) return setError(errorMessage(failure?.value, NETWORK_ERROR));
        setAnswers(new Map());
        setOmitted(new Set());
        setStep({ name: "vorschau", ...data });
      } catch {
        setPin("");
        setError(NETWORK_ERROR);
      }
    });
  }

  function activate() {
    const transientPin = pin;
    setPin("");
    setError(null);
    startTransition(async () => {
      try {
        const { error: failure } = await getBrowserApi().api.v1.edaten.freischaltung.post({
          certificateId,
          pin: transientPin,
        });
        if (!failure) return setStep({ name: "freigeschaltet" });
        setError(errorMessage(failure.value, NETWORK_ERROR));
      } catch {
        setError(NETWORK_ERROR);
      }
      setStep({ name: "zugang" });
    });
  }

  if (step.name === "zugang") {
    if (!active.length)
      return (
        <StepLayout actions={<CloseButton onClose={onClose} />}>
          <p>
            Für den Abruf brauchst du ein gültiges{" "}
            <Link href="/app/zertifikate" className="underline underline-offset-4">
              ELSTER-Zertifikat
            </Link>
            .
          </p>
        </StepLayout>
      );
    return (
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          load();
        }}
      >
        <StepLayout
          error={error}
          actions={
            <>
              <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
                Abbrechen
              </Button>
              <Button type="submit" variant="accent" size="lg" disabled={pending || !pin}>
                {pending ? "Wird abgerufen …" : "Abrufen"}
              </Button>
            </>
          }
        >
          <p className="max-w-[62ch]">Du vergleichst zuerst mit deinen Einträgen. Vorher ändert sich nichts.</p>
          <CertificateSelect
            id="edaten-certificate"
            certificates={active}
            value={certificateId}
            disabled={pending}
            onChange={setCertificateId}
          />
          <div className="flex max-w-md flex-col gap-2">
            <Label htmlFor="edaten-pin">Passwort des Zertifikats</Label>
            <Input
              id="edaten-pin"
              type="password"
              autoComplete="off"
              autoFocus
              value={pin}
              disabled={pending}
              onChange={(event) => setPin(event.target.value)}
              className="h-11 text-base md:text-base"
            />
          </div>
        </StepLayout>
      </form>
    );
  }

  if (step.name === "freischaltung")
    return (
      <StepLayout
        key={step.name}
        actions={
          <>
            <Button variant="ghost" size="lg" onClick={onCancel}>
              Abbrechen
            </Button>
            <Button variant="accent" size="lg" disabled={pending} onClick={activate}>
              {pending ? "Wird eingeschaltet …" : "Abruf einschalten"}
            </Button>
          </>
        }
      >
        <section className="flex flex-col gap-2">
          <StepHeading>Abruf von Bescheinigungen einschalten</StepHeading>
          <p className="max-w-[62ch]">
            ELSTER gibt deine Bescheinigungen erst heraus, wenn du dem Abruf einmal zugestimmt hast. Das geht direkt
            hier mit demselben Zertifikat. Die Daten stehen frühestens am nächsten Tag bereit.
          </p>
          <a
            className="inline-flex min-h-10 w-fit items-center gap-1.5 font-semibold text-accent underline underline-offset-4"
            href="https://www.elster.de/eportal/infoseite/belegabruf_(privatpersonen)"
            target="_blank"
            rel="noopener noreferrer"
          >
            Mehr dazu bei ELSTER <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        </section>
      </StepLayout>
    );

  if (step.name === "freigeschaltet")
    return (
      <StepLayout key={step.name} actions={<CloseButton onClose={onClose} />}>
        <section className="flex flex-col gap-2">
          <StepHeading>
            <CircleCheck aria-hidden="true" className="size-5 text-success" />
            Der Abruf ist eingeschaltet
          </StepHeading>
          <p className="max-w-[62ch]">ELSTER stellt deine Bescheinigungen frühestens am nächsten Tag bereit.</p>
        </section>
      </StepLayout>
    );

  const { vorhandeneIds, belege } = step;
  const matches = resolveMatches(
    belege.filter((beleg) => beleg.status !== "nicht_uebernehmbar"),
    answers,
  );
  const undecided = matches.filter((match) => match.status === "unklar").length;
  const selectable = matches.filter((match) => match.status === "neu" || match.status === "abweichend");
  const selected = selectable.filter(({ proposal }) => !omitted.has(proposal.id));
  const actionable = undecided > 0 || selectable.length > 0;

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const { error: failure } = await edatenRoute(jahr).import.post({
          vorhandeneIds,
          belege: selected.map(({ proposal: { id, titel, entry }, own }) => ({
            id,
            titel,
            entry,
            ...(own ? { ersetzt: { id: own.id, updatedAt: own.updatedAt } } : {}),
          })),
        });
        if (failure) {
          setError(errorMessage(failure.value, NETWORK_ERROR));
          if (failure.status === 409) {
            setStep({ name: "zugang" });
            router.refresh();
          }
          return;
        }
        toast.success(`${plural(selected.length, "Bescheinigung", "Bescheinigungen")} übernommen.`);
        onClose();
        router.refresh();
      } catch {
        setError(NETWORK_ERROR);
      }
    });
  }

  return (
    <StepLayout
      key={step.name}
      error={error}
      preview
      status={
        undecided === 1 ? "Eine Zuordnung fehlt noch" : undecided ? `${undecided} Zuordnungen fehlen noch` : undefined
      }
      actions={
        actionable ? (
          <>
            <Button variant="ghost" size="lg" onClick={onCancel}>
              Abbrechen
            </Button>
            <Button
              variant="accent"
              size="lg"
              aria-live="polite"
              className="disabled:bg-muted-foreground disabled:opacity-100"
              disabled={pending || undecided > 0 || !selected.length}
              onClick={save}
            >
              {pending ? "Wird übernommen …" : `${selected.length} übernehmen`}
            </Button>
          </>
        ) : (
          <CloseButton onClose={onClose} />
        )
      }
    >
      {!belege.length ? (
        <section className="flex flex-col gap-3 p-5">
          <StepHeading>Keine Bescheinigungen für {jahr}</StepHeading>
          <p className="max-w-[62ch] text-muted-foreground">
            ELSTER hat für {jahr} noch keine passenden Bescheinigungen. Die meisten Meldungen kommen bis Ende Februar
            des Folgejahres. Hast du den Abruf gerade erst eingeschaltet, versuch es morgen wieder.
          </p>
        </section>
      ) : (
        <ElsterComparison
          jahr={jahr}
          matches={matches}
          belege={belege}
          omitted={omitted}
          onSelect={(id, checked) => {
            const next = new Set(omitted);
            if (checked) next.delete(id);
            else next.add(id);
            setOmitted(next);
          }}
          onAnswer={(id, answer) => {
            const next = new Map(answers);
            if (answer) next.set(id, answer);
            else next.delete(id);
            setAnswers(next);
            const remaining = new Set(omitted);
            remaining.delete(id);
            setOmitted(remaining);
          }}
        />
      )}
    </StepLayout>
  );
}

function StepLayout({
  children,
  preview,
  actions,
  status,
  error,
}: {
  children: ReactNode;
  preview?: boolean;
  actions: ReactNode;
  status?: ReactNode;
  error?: string | null;
}) {
  return (
    <>
      <div className={cn("min-h-0 flex-1 scroll-pt-10 overflow-y-auto", !preview && "flex flex-col gap-6 p-5")}>
        {children}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t px-3.5 py-3 @min-[480px]:px-5 [&_button]:min-h-10 [&_button]:px-3.5 [&_button]:font-semibold">
        {error ? (
          <p role="alert" className="flex basis-full items-start gap-2 font-medium text-destructive-strong">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        ) : null}
        <p
          role="status"
          className="flex-1 basis-full text-[13px] text-muted-foreground empty:hidden @min-[560px]:basis-auto"
        >
          {status}
        </p>
        <div className="ml-auto flex flex-wrap justify-end gap-2">{actions}</div>
      </div>
    </>
  );
}

function StepHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h3
      ref={ref}
      tabIndex={-1}
      className="flex items-center gap-2 text-base font-semibold focus-visible:outline-accent"
    >
      {children}
    </h3>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <Button variant="outline" size="lg" onClick={onClose}>
      Schließen
    </Button>
  );
}
