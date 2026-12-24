"use client";

import type { Certificate } from "@tax-tracker/shared/contracts/certificate";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { ChevronDown, CircleAlert, CircleCheck, Landmark } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { CertificateSelect } from "@/components/app/certificate-select";
import { errorMessage } from "@/components/app/certificate-upload";
import { ENTRY_FIELDS, type EntryFieldSpec } from "@/components/app/entry-fields";
import { Amount } from "@/components/data-marks";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getBrowserApi } from "@/lib/api-client";
import { plural } from "@/lib/format";

const edatenRoute = (jahr: SupportedTaxYear) => getBrowserApi().api.v1.years({ jahr }).edaten;
type Abruf = NonNullable<Awaited<ReturnType<ReturnType<typeof edatenRoute>["post"]>>["data"]>;
type Vorschau = Extract<Abruf, { status: "vorschau" }>;
type Beleg = Vorschau["belege"][number];
type Vorschlag = Exclude<Beleg, { status: "nicht_uebernehmbar" }>;
type Step =
  | { name: "zugang" }
  | { name: "freischaltung" }
  | { name: "freigeschaltet" }
  | {
      name: "vorschau";
      vorhandeneIds: Vorschau["vorhandeneIds"];
      waehlbar: Vorschlag[];
      uebernommen: Vorschlag[];
      ohneEintrag: Beleg[];
    };

const NEU = "neu";
const AUSLASSEN = "auslassen";
const BETRAG_LABEL = { lstb: "Bruttolohn", "vor.kv_meldung": "Beiträge", "est1a.lohnersatz": "Leistung" } as const;
const NETWORK_ERROR = "Die App hat keine Antwort erhalten. Versuch es erneut.";
const RADIO_CLASS = "mt-0.5 size-4 shrink-0 accent-accent";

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
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" disabled={locked}>
          <Landmark aria-hidden="true" />
          Von ELSTER abrufen
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-2xl gap-0"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b px-5 py-4 pr-14">
          <DialogTitle className="text-lg leading-tight font-bold tracking-tight">Belege von ELSTER {jahr}</DialogTitle>
          <DialogDescription>
            Was Arbeitgeber, Krankenkassen und Behörden dem Finanzamt über dich gemeldet haben.
          </DialogDescription>
        </DialogHeader>
        <ElsterImportFlow jahr={jahr} certificates={certificates} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ElsterImportFlow({
  jahr,
  certificates,
  onClose,
}: {
  jahr: SupportedTaxYear;
  certificates: readonly Certificate[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [now] = useState(Date.now);
  const active = certificates.filter(({ validUntil }) => Date.parse(validUntil) > now);
  const [certificateId, setCertificateId] = useState(active[0]?.id ?? "");
  const [pin, setPin] = useState("");
  const [step, setStep] = useState<Step>({ name: "zugang" });
  const [choices, setChoices] = useState<Record<string, string>>({});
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
        const vorschlaege = data.belege.filter((beleg) => beleg.status !== "nicht_uebernehmbar");
        setChoices({});
        setStep({
          name: "vorschau",
          vorhandeneIds: data.vorhandeneIds,
          waehlbar: vorschlaege.filter(({ status }) => status !== "uebernommen"),
          uebernommen: vorschlaege.filter(({ status }) => status === "uebernommen"),
          ohneEintrag: data.belege.filter(({ status }) => status === "nicht_uebernehmbar"),
        });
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
          status={pending ? "ELSTER stellt deine Belege zusammen. Das dauert einen Moment." : undefined}
          actions={
            <>
              <Button type="button" variant="ghost" size="lg" onClick={onClose}>
                Abbrechen
              </Button>
              <Button type="submit" variant="accent" size="lg" disabled={pending || !pin}>
                {pending ? "Belege werden abgerufen …" : "Belege abrufen"}
              </Button>
            </>
          }
        >
          <p className="max-w-[62ch]">
            Du siehst zuerst eine Vorschau und wählst aus, was in deine Belege kommt. Vorher ändert sich nichts.
          </p>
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
            <Button variant="ghost" size="lg" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="accent" size="lg" disabled={pending} onClick={activate}>
              {pending ? "Wird eingeschaltet …" : "Belegabruf einschalten"}
            </Button>
          </>
        }
      >
        <section className="flex flex-col gap-2">
          <StepHeading>Belegabruf einmalig einschalten</StepHeading>
          <p className="max-w-[62ch]">
            ELSTER gibt deine Daten erst heraus, wenn du den Belegabruf eingeschaltet hast. Das geht direkt hier mit
            demselben Zertifikat. Die Belege stehen danach frühestens am nächsten Tag bereit.
          </p>
        </section>
      </StepLayout>
    );

  if (step.name === "freigeschaltet")
    return (
      <StepLayout key={step.name} actions={<CloseButton onClose={onClose} />}>
        <section className="flex flex-col gap-2">
          <StepHeading>
            <CircleCheck aria-hidden="true" className="size-5 text-success" />
            Der Belegabruf ist eingeschaltet
          </StepHeading>
          <p className="max-w-[62ch]">
            ELSTER stellt deine Belege frühestens am nächsten Tag bereit. Ruf sie dann hier noch einmal ab.
          </p>
        </section>
      </StepLayout>
    );

  const { vorhandeneIds, waehlbar, uebernommen, ohneEintrag } = step;
  const choiceOf = ({ id, status }: Vorschlag) => choices[id] ?? (status === "neu" ? NEU : undefined);
  const undecided = waehlbar.filter((beleg) => !choiceOf(beleg)).length;
  const selected = waehlbar.filter((beleg) => {
    const choice = choiceOf(beleg);
    return choice !== undefined && choice !== AUSLASSEN;
  });
  const usedByOther = (belegId: string, entryId: string) =>
    waehlbar.some((beleg) => beleg.id !== belegId && choiceOf(beleg) === entryId);

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const { error: failure } = await edatenRoute(jahr).import.post({
          vorhandeneIds,
          belege: selected.map((beleg) => {
            const replaced = beleg.vorhanden.find(({ id }) => id === choiceOf(beleg));
            return {
              id: beleg.id,
              titel: beleg.titel,
              entry: beleg.entry,
              ...(replaced ? { ersetzt: { id: replaced.id, updatedAt: replaced.updatedAt } } : {}),
            };
          }),
        });
        if (failure) {
          setError(errorMessage(failure.value, NETWORK_ERROR));
          if (failure.status === 409) {
            setStep({ name: "zugang" });
            router.refresh();
          }
          return;
        }
        toast.success(`${plural(selected.length, "Beleg", "Belege")} übernommen.`);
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
      status={
        !waehlbar.length ? undefined : undecided ? (
          <span className="font-medium text-warning">
            Bei {plural(undecided, "Beleg", "Belegen")} fehlt deine Entscheidung.
          </span>
        ) : (
          `${selected.length} von ${waehlbar.length} ausgewählt`
        )
      }
      actions={
        waehlbar.length ? (
          <>
            <Button variant="ghost" size="lg" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="accent" size="lg" disabled={pending || undecided > 0 || !selected.length} onClick={save}>
              {pending
                ? "Wird übernommen …"
                : selected.length
                  ? `${plural(selected.length, "Beleg", "Belege")} übernehmen`
                  : "Belege übernehmen"}
            </Button>
          </>
        ) : (
          <CloseButton onClose={onClose} />
        )
      }
    >
      <section className="flex flex-col gap-3">
        <StepHeading>{waehlbar.length ? "Was möchtest du übernehmen?" : "Nichts Neues zum Übernehmen"}</StepHeading>
        {waehlbar.length ? (
          <ul className="divide-y rounded-lg border">
            {waehlbar.map((beleg) => (
              <li key={beleg.id} className="flex flex-col gap-2 p-4">
                <BelegChoice
                  beleg={beleg}
                  choice={choiceOf(beleg)}
                  usedByOther={(entryId) => usedByOther(beleg.id, entryId)}
                  onChange={(choice) => setChoices((current) => ({ ...current, [beleg.id]: choice }))}
                />
                <BelegValues beleg={beleg} />
              </li>
            ))}
          </ul>
        ) : uebernommen.length ? null : (
          <p className="max-w-[62ch] text-muted-foreground">
            ELSTER hat für {jahr} noch keine passenden Belege. Die meisten Meldungen kommen bis Ende Februar des
            Folgejahres. Hast du den Belegabruf gerade erst eingeschaltet, versuch es morgen wieder.
          </p>
        )}
      </section>
      {uebernommen.length ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Schon übernommen</h3>
          <ul className="flex flex-col gap-1.5">
            {uebernommen.map((beleg) => (
              <li key={beleg.id} className="flex items-start gap-2">
                <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                <div className="min-w-0 flex-1">
                  {[beleg.titel, belegDetail(beleg)].filter(Boolean).join(", ")}
                  <BelegValues beleg={beleg} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {ohneEintrag.length ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Nicht übernehmbar</h3>
          <ul className="flex flex-col gap-3">
            {uniqueReasons(ohneEintrag).map((beleg) => (
              <li key={beleg.id} className="flex flex-col gap-1">
                <span className="font-medium">{beleg.titel}</span>
                {beleg.entry ? null : <span className="text-muted-foreground">{beleg.grund}</span>}
                <BelegValues beleg={beleg} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </StepLayout>
  );
}

function StepLayout({
  children,
  actions,
  status,
  error,
}: {
  children: ReactNode;
  actions: ReactNode;
  status?: ReactNode;
  error?: string | null;
}) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-5">{children}</div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-3">
        {error ? (
          <p role="alert" className="flex basis-full items-start gap-2 font-medium text-destructive-strong">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        ) : null}
        <p role="status" className="min-w-40 flex-1 text-muted-foreground">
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
    <h3 ref={ref} tabIndex={-1} className="flex items-center gap-2 text-base font-semibold outline-none">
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

function belegDetail({ entry }: Beleg): string | null {
  return entry?.kind === "lstb" ? entry.payload.arbeitgeber_label : null;
}

function uniqueReasons(belege: Beleg[]): Beleg[] {
  const seen = new Set<string>();
  return belege.filter((beleg) => {
    if (beleg.entry || beleg.nichtUebernommen.length) return true;
    const key = `${beleg.titel}\n${beleg.grund}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function BelegHead({ beleg, muted }: { beleg: Vorschlag; muted: boolean }) {
  const detail = belegDetail(beleg);
  return (
    <span
      className={cn(
        "flex min-w-0 flex-1 flex-col justify-between gap-x-4 gap-y-1 sm:flex-row",
        muted && "text-muted-foreground",
      )}
    >
      <span className="min-w-0">
        <span className="block font-semibold">{beleg.titel}</span>
        {detail ? <span className="block wrap-anywhere text-muted-foreground">{detail}</span> : null}
      </span>
      {beleg.amountCent === null ? null : (
        <span className="flex shrink-0 items-baseline gap-2 sm:block sm:text-right">
          <Amount value={beleg.amountCent / 100} className="block" />
          <span className="block text-xs text-muted-foreground">{BETRAG_LABEL[beleg.entry.kind]}</span>
        </span>
      )}
    </span>
  );
}

function BelegChoice({
  beleg,
  choice,
  usedByOther,
  onChange,
}: {
  beleg: Vorschlag;
  choice: string | undefined;
  usedByOther: (entryId: string) => boolean;
  onChange: (choice: string) => void;
}) {
  if (beleg.status === "neu")
    return (
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className={RADIO_CLASS}
          checked={choice === NEU}
          onChange={(event) => onChange(event.target.checked ? NEU : AUSLASSEN)}
        />
        <BelegHead beleg={beleg} muted={choice !== NEU} />
      </label>
    );

  const changed = beleg.status === "geaendert";
  const option = (value: string, label: ReactNode, hint?: ReactNode, disabled = false) => (
    <label key={value} className={cn("flex items-start gap-3", disabled ? "text-muted-foreground" : "cursor-pointer")}>
      <input
        type="radio"
        name={`edaten-${beleg.id}`}
        className={RADIO_CLASS}
        checked={choice === value}
        disabled={disabled}
        onChange={() => onChange(value)}
      />
      <span className="min-w-0">
        <span className="block font-medium wrap-anywhere">{label}</span>
        {hint ? <span className="block wrap-anywhere text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="contents">
        <BelegHead beleg={beleg} muted={choice === AUSLASSEN} />
      </legend>
      <p className={cn("flex items-start gap-2", choice ? "text-muted-foreground" : "font-medium text-warning")}>
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {changed
          ? "Diesen Beleg hast du schon übernommen. Die Werte unterscheiden sich inzwischen."
          : "Du hast schon einen Eintrag dieser Art. Was soll passieren?"}
      </p>
      {beleg.vorhanden.map((entry) => {
        const used = usedByOther(entry.id);
        return option(
          entry.id,
          changed ? "Werte von ELSTER übernehmen" : `„${entry.titel}“ ersetzen`,
          used ? (
            "Diesen Eintrag ersetzt schon ein anderer Beleg."
          ) : (
            <>
              Bisher {entry.kind === "lstb" ? `${entry.payload.arbeitgeber_label}, ` : null}
              {entry.amountCent === null ? "ohne Betrag" : <Amount value={entry.amountCent / 100} />}
              {entry.documentId ? ". Die Belegdatei bleibt verknüpft." : null}
            </>
          ),
          used,
        );
      })}
      {changed ? null : option(NEU, "Zusätzlich übernehmen", "Dann zählen beide Einträge.")}
      {option(AUSLASSEN, changed ? "Meinen Eintrag behalten" : "Nicht übernehmen")}
    </fieldset>
  );
}

function BelegValues({ beleg }: { beleg: Beleg }) {
  const { entry, nichtUebernommen } = beleg;
  const specs: readonly EntryFieldSpec[] = entry ? ENTRY_FIELDS[entry.kind] : [];
  const values = specs.flatMap(({ name, label, type, nr }) => {
    const value: unknown = Reflect.get(entry?.payload ?? {}, name.replace("payload.", ""));
    if (value === undefined || value === false) return [];
    return [{ key: name, label, nr, value: type === "euro" ? <Amount value={Number(value) / 100} /> : String(value) }];
  });
  if (!values.length && !nichtUebernommen.length) return null;
  return (
    <details className="group">
      <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 text-muted-foreground hover:text-foreground">
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180" />
        <span>
          {values.length ? "Alle Werte" : "Werte ansehen"}
          {values.length && nichtUebernommen.length
            ? `, ${plural(nichtUebernommen.length, "Angabe", "Angaben")} ohne Übernahme`
            : null}
        </span>
      </summary>
      <div className="mt-1 flex flex-col gap-4 rounded-lg bg-muted/50 p-3">
        {values.length ? <ValueList rows={values} /> : null}
        {nichtUebernommen.length ? (
          <div className="flex flex-col gap-1.5">
            <p className="font-medium">Diese Angaben übernimmt die App nicht. Prüf, ob du sie selbst einträgst.</p>
            <ValueList
              rows={nichtUebernommen.map((angabe, index) => ({
                key: String(index),
                label: angabe.label,
                value: "cent" in angabe ? <Amount value={angabe.cent / 100} /> : angabe.text,
              }))}
            />
          </div>
        ) : null}
      </div>
    </details>
  );
}

function ValueList({ rows }: { rows: { key: string; label: string; nr?: string; value: ReactNode }[] }) {
  return (
    <dl className="flex flex-col gap-1.5">
      {rows.map(({ key, label, nr, value }) => (
        <div key={key} className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{nr ? `${label}, Zeile ${nr}` : label}</dt>
          <dd className="text-right wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
