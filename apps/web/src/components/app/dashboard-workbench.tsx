"use client";

import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import { JAHRESWERTE, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import {
  ArrowRight,
  Check,
  ChevronRight,
  FileCheck2,
  FileText,
  ReceiptText,
  ScanSearch,
  Send,
  UserRound,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Amount, HerkunftMark } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getBrowserApi } from "@/lib/api-client";
import { formatDate, formatEuro, plural } from "@/lib/format";
import { amountTone, asEquipment, type dashboardState, type OpenEntry } from "./dashboard-state";
import { recheckElster } from "./elster-recheck";
import type { StaettenOptions } from "./entry-fields";
import { ReceiptTray } from "./receipt-tray";
import { Surface, SurfaceTitle } from "./screen";

const EntryForm = dynamic(() => import("./entry-form").then((module) => module.EntryForm));
const stepIcons = [UserRound, FileText, ReceiptText, ScanSearch, Send];
const primary = "h-auto min-h-11 max-w-full px-3 py-2 font-semibold whitespace-normal sm:px-4";
const quiet = "min-h-10 px-1 text-xs font-semibold text-accent underline-offset-4 hover:underline sm:text-sm";
const taskRow = "flex w-full items-center gap-2 py-3 text-left text-sm sm:gap-3 sm:text-base";
const taskIcon = "grid size-8 shrink-0 place-items-center rounded-md sm:size-10";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Dashboard = ReturnType<typeof dashboardState>;

function Journey({ steps, active }: Pick<Dashboard, "steps" | "active">) {
  return (
    <ol
      aria-label="Schritte der Steuererklärung"
      className="grid grid-cols-5 px-0.5 py-4 sm:flex sm:px-5 lg:px-10 lg:py-5"
    >
      {steps.map(({ label, href, done }, index) => {
        const Icon = done ? Check : stepIcons[index]!;
        return (
          <li key={label} className="relative flex min-w-0 items-center justify-center sm:not-last:flex-1">
            <Link
              href={href}
              aria-current={index === active ? "step" : undefined}
              className={cn(
                "group z-1 flex flex-col items-center gap-1.5 rounded-sm text-[clamp(0.57rem,2.7vw,0.75rem)] font-semibold sm:flex-row lg:gap-2.5 lg:text-sm",
                done ? "text-success" : index === active ? "text-accent" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full ring-4 ring-card lg:size-9",
                  done
                    ? "bg-success-subtle"
                    : index === active
                      ? "bg-accent text-white sm:ring-accent-subtle"
                      : "border bg-background",
                )}
              >
                <Icon aria-hidden="true" className="size-4 lg:size-[18px]" />
              </span>
              <span className="group-hover:underline">{label}</span>
              {done && <span className="sr-only">erledigt</span>}
            </Link>
            {index < steps.length - 1 && (
              <span
                className={cn(
                  "absolute top-3.5 left-1/2 h-0.5 w-full sm:static sm:mx-2 sm:flex-1 lg:mx-5",
                  done ? "bg-success/30" : "bg-border",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Progress({ total, open }: { total: number; open: number }) {
  const sorted = total - open;
  return (
    <div
      className={cn(
        "col-span-2 flex items-center gap-2 text-xs sm:col-span-1 sm:text-sm lg:text-base",
        open ? "text-accent" : "text-success",
      )}
    >
      <svg
        viewBox="0 0 42 42"
        aria-hidden="true"
        className="size-7 lg:size-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="5.5"
      >
        <circle cx="21" cy="21" r="17" opacity=".16" />
        <circle
          cx="21"
          cy="21"
          r="17"
          transform="rotate(-90 21 21)"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={(100 * open) / total}
          className="receipt-progress"
        />
        <path d="m14 21 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
      </svg>
      <span>
        <strong>
          {sorted} von {total}
        </strong>{" "}
        {total === 1 ? "Beleg" : "Belegen"} sortiert
      </span>
    </div>
  );
}

function RollingAmount({ cent, from }: { cent: number; from?: number }) {
  const [value, setValue] = useState(() => (from !== undefined && !reducedMotion() ? from : cent));
  useEffect(() => {
    if (from === undefined || from === cent || reducedMotion()) return;
    const delta = from - cent;
    const start = performance.now();
    let frame = requestAnimationFrame(roll);
    function roll(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / 440));
      setValue(Math.round(cent + delta * (1 - progress) ** 3));
      if (progress < 1) frame = requestAnimationFrame(roll);
    }
    return () => cancelAnimationFrame(frame);
  }, [cent, from]);

  return (
    <div className="relative mt-1 flex items-center">
      <Amount
        className="text-[clamp(1.375rem,6vw,2rem)] font-semibold tracking-tight wrap-anywhere whitespace-normal"
        value={value / 100}
      />
      {from !== undefined && cent > from && (
        <span
          aria-hidden="true"
          className="receipt-delta pointer-events-none absolute right-0 rounded-full bg-success-subtle px-2 py-1 font-mono text-xs font-semibold text-success"
        >
          +{formatEuro((cent - from) / 100)}
        </span>
      )}
    </div>
  );
}

type Totals = { werbungskosten: number; positions: number; gross: number; certificates: number };

function AnlageN({
  werbungskosten,
  positions,
  gross,
  certificates,
  pauschbetrag,
  from,
}: Totals & { pauschbetrag: number; from?: number }) {
  const difference = werbungskosten - pauschbetrag;
  const progress = Math.min(100, (100 * werbungskosten) / pauschbetrag);
  return (
    <Surface aria-labelledby="anlage-n-titel" className="min-w-0">
      <SurfaceTitle id="anlage-n-titel">Anlage N</SurfaceTitle>
      <dl className="mt-4 text-sm">
        <div>
          <dt className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-semibold sm:text-base">Werbungskosten</span>
            <span className="text-muted-foreground">{plural(positions, "Position", "Positionen")} · Vorschau</span>
          </dt>
          <dd className={difference > 0 ? "text-success" : "text-foreground"}>
            <RollingAmount key={`${werbungskosten}-${from}`} cent={werbungskosten} from={from} />
            <div
              role="progressbar"
              aria-label="Werbungskosten im Verhältnis zum Pauschbetrag"
              aria-valuenow={Math.round(progress)}
              className="my-2 h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  "h-full rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-500",
                  difference > 0 ? "bg-success" : "bg-accent",
                )}
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className={difference > 0 ? "text-success" : "text-muted-foreground"}>
              {difference === 0 ? (
                "Die Vorschau entspricht dem Pauschbetrag."
              ) : (
                <>
                  <Amount value={Math.abs(difference) / 100} /> {difference > 0 ? "über" : "unter"} dem Pauschbetrag
                </>
              )}
            </p>
          </dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3">
          <dt className="text-muted-foreground">Arbeitnehmer-Pauschbetrag</dt>
          <dd>
            <Amount value={pauschbetrag / 100} />
          </dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-3">
          <dt>
            <p className="font-semibold sm:text-base">Bruttoarbeitslohn</p>
            <p className="mt-0.5 text-muted-foreground">
              {plural(certificates, "Lohnsteuerbescheinigung", "Lohnsteuerbescheinigungen")}
            </p>
          </dt>
          <dd>
            <Amount value={gross / 100} className={amountTone(gross)} />
          </dd>
        </div>
      </dl>
    </Surface>
  );
}

type Undo = { entry: OpenEntry; removed: boolean; previousCosts: number };

export function DashboardWorkbench({
  jahr,
  state,
  entries,
  documents,
  staetten,
  ericNoticeAcknowledged,
  ...totals
}: Totals & {
  jahr: SupportedTaxYear;
  state: Dashboard;
  entries: OpenEntry[];
  documents: DocumentList["documents"] | null;
  staetten: StaettenOptions;
  ericNoticeAcknowledged: boolean;
}) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [undo, setUndo] = useState<Undo>();
  const [tucking, setTucking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [validating, startValidation] = useTransition();
  const { next, steps, active, total, locked, empty, receipts, declaration, hasProfile } = state;
  const index = Math.max(
    0,
    entries.findIndex(({ id }) => id === selected),
  );
  const current = locked ? undefined : entries[index];
  const behind = current && entries.length > 1 ? entries[(index + 1) % entries.length] : undefined;
  const equipment = current && asEquipment(jahr, current);
  const document = current?.documentId && documents?.find(({ id }) => id === current.documentId);
  const complete = !current && !empty;
  const busy = pending || validating || tucking;
  const gain = undo ? totals.werbungskosten - undo.previousCosts : 0;

  async function finish(entry: OpenEntry, removed: boolean) {
    if (!reducedMotion()) {
      setTucking(true);
      await new Promise((resolve) => setTimeout(resolve, 280));
    }
    startTransition(() => {
      setTucking(false);
      setUndo({ entry, removed, previousCosts: totals.werbungskosten });
      setSelected(behind?.id);
      router.refresh();
    });
  }

  function answer(action: "private" | NonNullable<typeof equipment>) {
    if (!current) return;
    startTransition(async () => {
      const route = getBrowserApi().api.v1.years({ jahr }).entries({ id: current.id });
      try {
        const { error } = action === "private" ? await route.delete() : await route.put(action);
        if (error) throw error;
        await finish(current, action === "private");
      } catch {
        toast.error("Der Eintrag konnte nicht geändert werden. Versuch es erneut.");
        router.refresh();
      }
    });
  }

  function restore() {
    if (!undo || locked) return;
    const { id, ...entry } = undo.entry;
    startTransition(async () => {
      const route = getBrowserApi().api.v1.years({ jahr }).entries;
      try {
        const { data } = undo.removed ? await route.post(entry) : await route({ id }).put(entry);
        if (!data) throw new Error();
        startTransition(() => {
          setUndo(undefined);
          setSelected(data.id);
          router.refresh();
        });
      } catch {
        toast.error("Der Eintrag konnte nicht wiederhergestellt werden.");
        router.refresh();
      }
    });
  }

  const title = current
    ? equipment
      ? `Gehört „${current.titel}“ zu deinen Arbeitsmitteln?`
      : `Wie möchtest du „${current.titel}“ zuordnen?`
    : complete
      ? next.title
      : "Erfasse deinen ersten Beleg";
  return (
    <>
      <Surface className="overflow-hidden p-0 sm:p-0" aria-labelledby="dashboard-prompt">
        <Journey steps={steps} active={active} />
        <div
          className={cn(
            "receipt-hero grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-center gap-y-3 p-4 motion-safe:transition-colors motion-safe:duration-500 sm:px-5 sm:py-6 lg:gap-y-4 lg:px-10 lg:py-7",
            complete ? "bg-success-subtle" : "bg-accent-subtle",
          )}
        >
          {total > 0 && <Progress open={entries.length} total={total} />}
          <h2
            id="dashboard-prompt"
            ref={heading}
            tabIndex={-1}
            aria-live="polite"
            className="max-w-[29ch] text-[clamp(1.125rem,4.9vw,2.125rem)] leading-[1.22] font-bold tracking-[-0.03em] wrap-anywhere outline-none sm:text-2xl lg:text-[2.125rem]"
          >
            {title}
          </h2>
          <div
            className={cn(
              "flex justify-center sm:col-start-2 sm:row-start-1",
              total ? "sm:row-span-4" : "sm:row-span-3",
            )}
          >
            <ReceiptTray
              jahr={jahr}
              current={current}
              behind={behind}
              complete={total > 0 && !entries.length}
              tucking={tucking}
            />
          </div>
          {current ? (
            <>
              <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 text-xs sm:col-span-1 sm:gap-x-3 sm:text-sm">
                {current.payload.betrag_cent !== undefined && (
                  <Amount
                    className="font-semibold wrap-anywhere whitespace-normal lg:text-lg"
                    value={current.payload.betrag_cent / 100}
                  />
                )}
                {document ? (
                  <button
                    disabled={busy}
                    className="flex min-w-0 items-center gap-1.5 font-mono text-muted-foreground hover:text-accent hover:underline"
                    onClick={() => setEditing(true)}
                  >
                    <FileText aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">{document.filename}</span>
                  </button>
                ) : (
                  <>
                    {current.datum && (
                      <time className="font-mono text-muted-foreground" dateTime={current.datum}>
                        {formatDate(current.datum)}
                      </time>
                    )}
                    <HerkunftMark
                      herkunft={current.herkunft}
                      className="rounded-full bg-card/70 px-2 py-1 text-[11px] sm:text-xs"
                    />
                  </>
                )}
              </div>
              <div className="col-span-2 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:justify-between sm:col-span-1 lg:gap-x-3">
                <Button
                  className={cn(primary, "receipt-assign max-sm:w-full")}
                  variant="accent"
                  disabled={busy}
                  onClick={() => (equipment ? answer(equipment) : setEditing(true))}
                >
                  <Check aria-hidden="true" />
                  {equipment ? "Als Arbeitsmittel zuordnen" : "Jetzt zuordnen"}
                </Button>
                <Button
                  className="receipt-private h-10 bg-card/80 text-xs text-accent hover:bg-card sm:h-11 sm:text-sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => answer("private")}
                >
                  Nein, privat
                </Button>
                {equipment && (
                  <button className={quiet} disabled={busy} onClick={() => setEditing(true)}>
                    Andere Art
                  </button>
                )}
                {behind && (
                  <button className={quiet} disabled={busy} onClick={() => setSelected(behind.id)}>
                    Später
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="col-span-2 max-w-[48ch] text-sm sm:col-span-1 lg:text-base">
                {complete ? next.description : "Sammle hier deine Belege und ordne sie deiner Steuererklärung zu."}
              </p>
              <div className="col-span-2 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 sm:col-span-1">
                {complete && next.validate && ericNoticeAcknowledged ? (
                  <Button
                    variant="accent"
                    className={primary}
                    disabled={busy}
                    onClick={() =>
                      startValidation(async () => {
                        await recheckElster(jahr);
                        router.refresh();
                      })
                    }
                  >
                    <FileCheck2 aria-hidden="true" />
                    {validating ? "ELSTER prüft …" : next.action}
                  </Button>
                ) : (
                  <Button asChild variant="accent" className={primary}>
                    <Link href={complete ? next.href : receipts}>
                      {complete ? next.action : "Beleg erfassen"}
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                )}
                {!complete && !hasProfile && (
                  <Link href={next.href} className={cn(quiet, "inline-flex items-center")}>
                    {next.action}
                  </Link>
                )}
              </div>
            </>
          )}
        </div>
      </Surface>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Surface aria-labelledby="aufgaben-titel" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SurfaceTitle id="aufgaben-titel" className="text-base sm:text-lg">
              Deine Aufgaben
            </SurfaceTitle>
            {entries.length ? (
              <Badge className="h-6 bg-warning-subtle text-warning">
                {plural(entries.length, "Beleg", "Belege")} offen
              </Badge>
            ) : total > 0 ? (
              <Badge className="h-6 bg-success-subtle text-success">
                <Check aria-hidden="true" />
                Belege erledigt
              </Badge>
            ) : null}
          </div>
          <div className="mt-2 divide-y">
            {undo && !locked && (
              <div className={cn(taskRow, "text-success")}>
                <span className={cn(taskIcon, "bg-success-subtle")}>
                  <Check aria-hidden="true" className="size-5" />
                </span>
                <div role="status" className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{undo.entry.titel}</p>
                  <p className="text-xs wrap-anywhere sm:text-sm">
                    {undo.removed ? (
                      "Als privat entfernt"
                    ) : gain > 0 ? (
                      <>
                        <span className="font-mono">+{formatEuro(gain / 100)}</span> Werbungskosten
                      </>
                    ) : (
                      "Zugeordnet"
                    )}
                  </p>
                </div>
                <button
                  className="min-h-10 text-sm font-semibold underline underline-offset-4"
                  disabled={busy}
                  onClick={restore}
                >
                  Rückgängig
                </button>
              </div>
            )}
            {current && (
              <div className="max-h-80 [scrollbar-width:thin] divide-y overflow-y-auto">
                {entries.map((entry) => (
                  <button
                    key={entry.id}
                    disabled={busy}
                    aria-current={current === entry ? "true" : undefined}
                    className={cn(
                      taskRow,
                      "hover:text-accent focus-visible:-outline-offset-2 aria-current:text-accent",
                    )}
                    onClick={() => {
                      if (entry === current) setEditing(true);
                      else {
                        setSelected(entry.id);
                        heading.current?.focus();
                      }
                    }}
                  >
                    <span
                      className={cn(
                        taskIcon,
                        entry === current ? "bg-accent text-white" : "bg-accent-subtle text-accent",
                      )}
                    >
                      <ReceiptText aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{entry.titel}</span>
                      <span className="block text-xs text-muted-foreground sm:text-sm">
                        {entry.datum && `${formatDate(entry.datum)} · `}
                        {entry.via === "web" ? "Web" : "KI-Chat"}
                      </span>
                    </span>
                    {entry.payload.betrag_cent !== undefined && (
                      <Amount
                        className="max-w-1/2 text-xs wrap-anywhere whitespace-normal sm:text-sm"
                        value={entry.payload.betrag_cent / 100}
                      />
                    )}
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <Link href={next.href} className={cn(taskRow, "hover:text-accent")}>
              <span className={cn(taskIcon, "bg-muted text-muted-foreground")}>
                <FileCheck2 aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1 font-semibold wrap-anywhere">
                {next.validate ? "ELSTER-Prüfung" : next.action}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-1 border-t pt-2">
            <Link className={cn(quiet, "inline-flex items-center")} href={receipts}>
              Belege ansehen
            </Link>
            <Link className={cn(quiet, "inline-flex items-center gap-1")} href={declaration}>
              Zur Erklärung <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </Surface>
        <AnlageN {...totals} pauschbetrag={JAHRESWERTE[jahr].an_pauschbetrag_cent} from={undo?.previousCosts} />
      </div>
      {current && (
        <Dialog open={editing} onOpenChange={setEditing}>
          <DialogContent
            className="h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-7xl gap-0"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              heading.current?.focus({ preventScroll: true });
            }}
          >
            <DialogHeader className="border-b pr-14">
              <DialogTitle className="truncate">{current.titel}</DialogTitle>
              <DialogDescription>Beleg prüfen und Eintragsart auswählen</DialogDescription>
            </DialogHeader>
            <EntryForm
              jahr={jahr}
              entry={current}
              initialKind={current.kind}
              documents={documents}
              staetten={staetten}
              onSaved={(kind) => {
                setEditing(false);
                if (kind === "offen") router.refresh();
                else void finish(current, false);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
