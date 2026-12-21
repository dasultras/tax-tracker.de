"use client";

import {
  AUSNAHME_ARTEN,
  AusnahmeSchema,
  TagesregelSchema,
  type GespeicherteAusnahme,
  type GespeicherteRegel,
} from "@tax-tracker/shared/contracts/kalender";
import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import type { CommuteDistance } from "@tax-tracker/shared/contracts/profile";
import { formatGermanDate } from "@tax-tracker/shared/german-date";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import {
  wohnortHinweis,
  kalenderSumme,
  type KalenderSumme,
  type KalenderTag,
  type Tagesart,
} from "@tax-tracker/shared/steuer/kalender";
import { cn } from "cn";
import { CalendarCheck, CalendarRange, ChevronLeft, ChevronRight, Plus, Receipt, Repeat, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Popover } from "radix-ui";
import { useRef, useState, useTransition, type FormEvent, type ReactNode, type SyntheticEvent } from "react";
import { toast } from "sonner";
import { ENTRY_LABELS } from "@/components/app/entry-fields";
import { confirmEntryClose, EntryForm } from "@/components/app/entry-form";
import type { WohnortOption } from "@/components/app/profile-values";
import { Surface, SurfaceTitle, ScreenHeader } from "@/components/app/screen";
import { staetteColor } from "@/components/app/staetten-timeline";
import { TransmittedNotice } from "@/components/app/tax-year";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getBrowserApi } from "@/lib/api-client";

type Staette = { id: string; label: string; von?: string; bis?: string };
type Kalender = {
  tage: KalenderTag[];
  regeln: GespeicherteRegel[];
  ausnahmen: GespeicherteAusnahme[];
  summe: KalenderSumme;
  feiertage: { datum: string; name: string }[];
};
type Beleg = Pick<Entry, "titel" | "kind"> & { id: string; datum: string };
type Ausnahmeart = GespeicherteAusnahme["art"];
type DialogState =
  | { art: "regel" }
  | { art: "ende"; regel: GespeicherteRegel }
  | { art: "ausnahme"; ab: string }
  | { art: "beleg"; datum: string }
  | null;

const MONATE = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const ART_LABELS: Record<Tagesart, string> = {
  fahrt: "Fahrt",
  homeoffice: "Homeoffice",
  dienstreise: "Dienstreise",
  urlaub: "Urlaub",
  krank: "Krank",
  feiertag: "Feiertag",
  frei: "Frei",
};
const ART_CLASSES: Record<Exclude<Tagesart, "fahrt">, string> = {
  homeoffice: "bg-accent-subtle text-accent-subtle-foreground",
  dienstreise: "bg-warning-subtle text-foreground",
  urlaub: "bg-success-subtle text-foreground",
  krank: "bg-destructive-subtle text-foreground",
  feiertag: "bg-muted text-muted-foreground",
  frei: "text-muted-foreground",
};
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function isoDay(datum: string): number {
  return ((new Date(`${datum}T00:00:00`).getDay() + 6) % 7) + 1;
}

function rhythmText({ wochentage, alle_n_wochen }: GespeicherteRegel): string {
  const days = wochentage
    .toSorted((a, b) => a - b)
    .map((day) => WOCHENTAGE[day - 1])
    .join(", ");
  return alle_n_wochen === 1 ? `${days} jede Woche` : `${days} alle ${alle_n_wochen} Wochen`;
}

function periodText(ab: string, bis: string | undefined): string {
  if (!bis) return `ab ${formatGermanDate(ab)}`;
  return ab === bis ? `am ${formatGermanDate(ab)}` : `${formatGermanDate(ab)} – ${formatGermanDate(bis)}`;
}

export function KalenderView({
  jahr,
  kalender,
  commuteDistances,
  wohnorte,
  staetten,
  belege,
  documents,
  locked,
}: {
  jahr: SupportedTaxYear;
  kalender: Kalender;
  commuteDistances: CommuteDistance[];
  wohnorte: readonly WohnortOption[];
  staetten: Staette[];
  belege: Beleg[];
  documents: DocumentList["documents"] | null;
  locked: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [today] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [ansicht, setAnsicht] = useState<"monat" | "jahr">("monat");
  const [monat, setMonat] = useState(() => (today.startsWith(String(jahr)) ? Number(today.slice(5, 7)) - 1 : 0));
  const [dialog, setDialog] = useState<DialogState>(null);
  const feiertage = new Map(kalender.feiertage.map(({ datum, name }) => [datum, name]));
  const belegeAm = new Map<string, Beleg[]>();
  for (const beleg of belege) belegeAm.set(beleg.datum, [...(belegeAm.get(beleg.datum) ?? []), beleg]);
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const rememberTrigger = (event: SyntheticEvent<HTMLElement>) => {
    dialogTrigger.current = event.currentTarget;
  };
  const restoreFocus = (event: Event) => {
    if (!dialogTrigger.current?.isConnected) return;
    event.preventDefault();
    dialogTrigger.current.focus();
  };
  const [entryUnsaved, setEntryUnsaved] = useState(false);
  const overlapsYear = ({ ab, bis }: GespeicherteRegel | GespeicherteAusnahme) =>
    ab <= `${jahr}-12-31` && (!bis || bis >= `${jahr}-01-01`);
  const regeln = kalender.regeln.filter(overlapsYear);
  const ausnahmen = kalender.ausnahmen.filter(overlapsYear);
  const defaultDatum = today.startsWith(String(jahr)) ? today : `${jahr}-01-01`;
  const staetteName = (id: string | undefined) => staetten.find((staette) => staette.id === id)?.label ?? "Stätte";
  const staetteIndex = (id: string | undefined) => staetten.findIndex((staette) => staette.id === id);

  const closeDialog = (started: DialogState) => setDialog((current) => (current === started ? null : current));

  function mutate(action: () => Promise<{ error: { value: unknown } | null }>, success: string) {
    if (locked) return;
    const started = dialog;
    startTransition(async () => {
      const { error } = await action();
      if (error) {
        const { value } = error;
        const message =
          value && typeof value === "object" && "message" in value && typeof value.message === "string"
            ? value.message
            : "Der Kalender konnte nicht gespeichert werden.";
        toast.error(message);
        return;
      }
      toast.success(success);
      closeDialog(started);
      router.refresh();
    });
  }

  const addAusnahme = (body: Omit<GespeicherteAusnahme, "id">, replaces?: string) =>
    mutate(
      () =>
        replaces
          ? getBrowserApi().api.v1.kalender.ausnahmen({ id: replaces }).put(body)
          : getBrowserApi().api.v1.kalender.ausnahmen.post(body),
      "Ausnahme gespeichert.",
    );
  const removeAusnahme = (id: string) =>
    mutate(() => getBrowserApi().api.v1.kalender.ausnahmen({ id }).delete(), "Ausnahme entfernt.");
  const removeRegel = (id: string) =>
    mutate(() => getBrowserApi().api.v1.kalender.regeln({ id }).delete(), "Regel entfernt.");

  function pill(tag: KalenderTag) {
    if (tag.art === "frei") return null;
    const label =
      tag.art === "fahrt"
        ? staetteName(tag.staette_id)
        : tag.art === "feiertag"
          ? (feiertage.get(tag.datum) ?? "Feiertag")
          : ART_LABELS[tag.art];
    return (
      <span
        className={cn(
          "block truncate rounded-md px-1.5 py-0.5 text-xs leading-snug font-semibold",
          tag.art === "fahrt" ? "text-white" : ART_CLASSES[tag.art],
          tag.ausnahme_id && "outline-1 outline-offset-[-1px] outline-current outline-dashed",
        )}
        style={
          tag.art === "fahrt" ? { backgroundColor: staetteColor(Math.max(0, staetteIndex(tag.staette_id))) } : undefined
        }
      >
        {label}
      </span>
    );
  }

  function dayStatus(tag: KalenderTag): string {
    const art =
      tag.art === "fahrt"
        ? `Fahrt zu ${staetteName(tag.staette_id)}`
        : tag.art === "feiertag"
          ? (feiertage.get(tag.datum) ?? "Feiertag")
          : ART_LABELS[tag.art];
    return `${art}${tag.ausnahme_id ? " (Ausnahme)" : ""}`;
  }

  function dayLabel(tag: KalenderTag): string {
    const anzahl = belegeAm.get(tag.datum)?.length ?? 0;
    return `${formatGermanDate(tag.datum)}: ${dayStatus(tag)}${
      anzahl ? `, ${anzahl === 1 ? "1 Beleg" : `${anzahl} Belege`}` : ""
    }`;
  }

  function dayPopover(tag: KalenderTag, trigger: ReactNode) {
    const ausnahme = ausnahmen.find(({ id }) => id === tag.ausnahme_id);
    const replaces = ausnahme?.ab === tag.datum && ausnahme.bis === tag.datum ? ausnahme.id : undefined;
    const choose = (art: Ausnahmeart, staette_id?: string) =>
      addAusnahme({ art, staette_id, ab: tag.datum, bis: tag.datum }, replaces);
    return (
      <Popover.Root key={tag.datum}>
        <Popover.Trigger asChild onClick={rememberTrigger}>
          {trigger}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            sideOffset={6}
            collisionPadding={12}
            className="z-50 grid max-h-(--radix-popover-content-available-height) w-64 gap-1 overflow-y-auto rounded-lg border bg-popover p-2 text-sm text-popover-foreground shadow-lg"
          >
            <p className="px-2 pt-1 pb-2 font-semibold">
              {WOCHENTAGE[isoDay(tag.datum) - 1]}, {formatGermanDate(tag.datum)}
            </p>
            {locked ? (
              <p className="px-2 pb-1">{dayStatus(tag)}</p>
            ) : (
              <>
                {staetten
                  .filter(({ von, bis }) => (!von || von <= tag.datum) && (!bis || tag.datum <= bis))
                  .map((staette) => (
                    <DayOption key={staette.id} disabled={pending} onClick={() => choose("fahrt", staette.id)}>
                      Fahrt · {staette.label}
                    </DayOption>
                  ))}
                {AUSNAHME_ARTEN.filter((art) => art !== "fahrt").map((art) => (
                  <DayOption key={art} disabled={pending} onClick={() => choose(art)}>
                    {ART_LABELS[art]}
                  </DayOption>
                ))}
                <DayOption disabled={pending} onClick={() => setDialog({ art: "ausnahme", ab: tag.datum })}>
                  <CalendarRange aria-hidden="true" className="size-4" /> Zeitraum eintragen …
                </DayOption>
                {ausnahme ? (
                  <DayOption disabled={pending} onClick={() => removeAusnahme(ausnahme.id)}>
                    <Trash2 aria-hidden="true" className="size-4" /> Ausnahme {periodText(ausnahme.ab, ausnahme.bis)}{" "}
                    entfernen
                  </DayOption>
                ) : null}
              </>
            )}
            {(!locked || belegeAm.has(tag.datum)) && (
              <div className="mt-1 grid gap-1 border-t pt-2">
                <p className="px-2 text-xs font-semibold text-muted-foreground">Belege</p>
                {belegeAm.get(tag.datum)?.map((beleg) => (
                  <a
                    key={beleg.id}
                    href={`/app/belege?jahr=${jahr}#entry-${beleg.id}`}
                    className="grid rounded-md px-2 py-1.5 hover:bg-accent-subtle"
                  >
                    <span className="truncate font-medium">{beleg.titel}</span>
                    <small className="truncate text-xs text-muted-foreground">{ENTRY_LABELS[beleg.kind]}</small>
                  </a>
                ))}
                {locked ? null : (
                  <DayOption disabled={pending} onClick={() => setDialog({ art: "beleg", datum: tag.datum })}>
                    <Receipt aria-hidden="true" className="size-4" /> Beleg erfassen …
                  </DayOption>
                )}
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  const monthDays = kalender.tage.filter(({ datum }) => Number(datum.slice(5, 7)) - 1 === monat);
  const summe = ansicht === "monat" ? kalenderSumme(monthDays) : kalender.summe;
  const missingHome = wohnortHinweis(summe);
  const summaryDays = ansicht === "monat" ? monthDays : kalender.tage;

  return (
    <div className="grid gap-6">
      <ScreenHeader
        title="Kalender"
        subtitle="Regeln legen fest, wann du fährst oder im Homeoffice bist. Ausnahmen und Feiertage gehen vor."
      >
        <AddMenu
          locked={locked}
          onTriggerClick={rememberTrigger}
          onSelect={(art) =>
            setDialog(
              art === "regel" ? { art } : art === "beleg" ? { art, datum: defaultDatum } : { art, ab: defaultDatum },
            )
          }
        />
      </ScreenHeader>
      {locked && <TransmittedNotice />}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Surface className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-0.5 rounded-xl bg-muted p-1" role="group" aria-label="Ansicht">
              {(["monat", "jahr"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={ansicht === value}
                  onClick={() => setAnsicht(value)}
                  className={cn(
                    "h-8 rounded-lg px-3.5 text-sm font-medium text-muted-foreground",
                    ansicht === value && "bg-card font-semibold text-foreground shadow-sm",
                  )}
                >
                  {value === "monat" ? "Monat" : "Jahr"}
                </button>
              ))}
            </div>
            {ansicht === "monat" ? (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Vorheriger Monat"
                  disabled={monat === 0}
                  onClick={() => setMonat(monat - 1)}
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <p className="w-36 text-center font-semibold" aria-live="polite">
                  {MONATE[monat]} {jahr}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Nächster Monat"
                  disabled={monat === 11}
                  onClick={() => setMonat(monat + 1)}
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            ) : (
              <p className="font-semibold">{jahr}</p>
            )}
          </div>

          {ansicht === "monat" ? (
            <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`${MONATE[monat]} ${jahr}`}>
              {WOCHENTAGE.map((day) => (
                <p
                  key={day}
                  className="pb-1 text-center text-xs font-semibold text-muted-foreground"
                  role="columnheader"
                >
                  {day}
                </p>
              ))}
              {Array.from({ length: isoDay(monthDays[0]!.datum) - 1 }, (_, index) => (
                <span key={`leer-${index}`} aria-hidden="true" />
              ))}
              {monthDays.map((tag) =>
                dayPopover(
                  tag,
                  <button
                    type="button"
                    aria-label={dayLabel(tag)}
                    className={cn(
                      "grid min-h-16 content-start gap-1 rounded-md border p-1 text-left hover:border-accent sm:min-h-20 sm:p-1.5",
                      tag.datum === today && "border-accent",
                      isoDay(tag.datum) >= 6 && tag.art === "frei" && "bg-muted/50",
                    )}
                  >
                    <span className="flex items-center justify-between gap-1 text-xs font-semibold tabular-nums">
                      {Number(tag.datum.slice(8))}
                      {belegeAm.has(tag.datum) ? (
                        <span className="inline-flex items-center gap-0.5 font-medium text-muted-foreground">
                          <Receipt aria-hidden="true" className="size-3" />
                          {belegeAm.get(tag.datum)!.length}
                        </span>
                      ) : null}
                    </span>
                    {pill(tag)}
                  </button>,
                ),
              )}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {MONATE.map((name, index) => {
                const days = kalender.tage.filter(({ datum }) => Number(datum.slice(5, 7)) - 1 === index);
                return (
                  <div key={name} className="grid content-start gap-1.5">
                    <button
                      type="button"
                      className="text-left text-sm font-semibold hover:text-accent"
                      onClick={() => {
                        setMonat(index);
                        setAnsicht("monat");
                      }}
                    >
                      {name}
                    </button>
                    <div className="grid grid-cols-7 gap-0.5">
                      {Array.from({ length: isoDay(days[0]!.datum) - 1 }, (_, offset) => (
                        <span key={`leer-${offset}`} aria-hidden="true" />
                      ))}
                      {days.map((tag) =>
                        dayPopover(
                          tag,
                          <button
                            type="button"
                            aria-label={dayLabel(tag)}
                            className={cn(
                              "aspect-square rounded-sm text-[10px] tabular-nums",
                              tag.art === "fahrt" ? "text-white" : ART_CLASSES[tag.art],
                              tag.art === "frei" && "bg-muted/40",
                              belegeAm.has(tag.datum) && "font-bold underline decoration-2 underline-offset-2",
                            )}
                            style={
                              tag.art === "fahrt"
                                ? { backgroundColor: staetteColor(Math.max(0, staetteIndex(tag.staette_id))) }
                                : undefined
                            }
                          >
                            {Number(tag.datum.slice(8))}
                          </button>,
                        ),
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>

        <div className="grid gap-4">
          <Surface className="grid gap-3">
            <SurfaceTitle>{ansicht === "monat" ? `${MONATE[monat]} · Tage` : `${jahr} · Tage`}</SurfaceTitle>
            <ul className="grid gap-2 text-sm">
              {wohnorte.length > 1
                ? summe.strecken.map(({ staette_id, wohnort_id, tage }) => (
                    <Legend
                      key={JSON.stringify([staette_id, wohnort_id])}
                      color={staetteColor(Math.max(0, staetteIndex(staette_id)))}
                      label={`${wohnorte.find((row) => row.id === wohnort_id)?.label ?? "Wohnort"} → ${staetteName(staette_id)}`}
                    >
                      {tage}
                    </Legend>
                  ))
                : staetten.map((staette, index) => (
                    <Legend key={staette.id} color={staetteColor(index)} label={`Fahrt · ${staette.label}`}>
                      {summe.fahrten[staette.id]?.tage ?? 0}
                    </Legend>
                  ))}
              {(["homeoffice", "dienstreise", "urlaub", "krank", "feiertag"] as const).map((art) => (
                <Legend key={art} className={ART_CLASSES[art]} label={ART_LABELS[art]}>
                  {summaryDays.filter((tag) => tag.art === art).length}
                </Legend>
              ))}
            </ul>
            {missingHome && <p className="text-sm">{missingHome}</p>}
            <p className="text-xs text-muted-foreground">Gestrichelt = Ausnahme.</p>
          </Surface>

          <Surface className="grid gap-3">
            <SurfaceTitle>Regeln</SurfaceTitle>
            {regeln.length ? (
              <ul className="grid gap-2 text-sm">
                {regeln.map((regel) => (
                  <li key={regel.id} className="flex items-start gap-2">
                    <Repeat aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent" />
                    <span className="min-w-0 flex-1">
                      {regel.art === "fahrt" ? staetteName(regel.staette_id) : "Homeoffice"} · {rhythmText(regel)} ·{" "}
                      {periodText(regel.ab, regel.bis)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Regel beenden"
                      disabled={locked || pending}
                      onClick={(event) => {
                        rememberTrigger(event);
                        setDialog({ art: "ende", regel });
                      }}
                    >
                      <CalendarCheck aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Regel entfernen"
                      disabled={locked || pending}
                      onClick={() => removeRegel(regel.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Noch keine Regel.</p>
            )}
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              disabled={locked || pending}
              onClick={(event) => {
                rememberTrigger(event);
                setDialog({ art: "regel" });
              }}
            >
              <Plus aria-hidden="true" /> Regel hinzufügen
            </Button>
          </Surface>

          <Surface className="grid gap-3">
            <SurfaceTitle>Ausnahmen</SurfaceTitle>
            {ausnahmen.length ? (
              <ul className="grid gap-2 text-sm">
                {ausnahmen.map((ausnahme) => (
                  <li key={ausnahme.id} className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      {ausnahme.art === "fahrt"
                        ? `Fahrt · ${staetteName(ausnahme.staette_id)}`
                        : ART_LABELS[ausnahme.art]}{" "}
                      · {periodText(ausnahme.ab, ausnahme.bis)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Ausnahme entfernen"
                      disabled={locked || pending}
                      onClick={() => removeAusnahme(ausnahme.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Noch keine Ausnahme.</p>
            )}
          </Surface>
        </div>
      </div>

      <Dialog
        open={dialog?.art === "beleg" && !locked}
        onOpenChange={(open) => {
          if (!open && confirmEntryClose(entryUnsaved)) setDialog(null);
        }}
      >
        <DialogContent
          className="h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-7xl gap-0"
          onCloseAutoFocus={restoreFocus}
        >
          <DialogHeader className="border-b px-5 py-3.5 pr-14">
            <DialogTitle className="text-lg font-bold">Beleg erfassen</DialogTitle>
            <DialogDescription>Neuer Eintrag für {jahr}, das Datum kommt aus dem Kalender.</DialogDescription>
          </DialogHeader>
          {dialog?.art === "beleg" ? (
            <EntryForm
              onUnsavedChange={setEntryUnsaved}
              jahr={jahr}
              documents={documents}
              commuteDistances={commuteDistances}
              wohnorte={wohnorte}
              staetten={staetten}
              initialKind="offen"
              initialDatum={dialog.datum}
              onSaved={() => {
                closeDialog(dialog);
                router.refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!locked && dialog !== null && dialog.art !== "beleg"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent className="w-[min(28rem,calc(100vw-2rem))] p-5" onCloseAutoFocus={restoreFocus}>
          {dialog?.art === "regel" ? (
            <RegelForm
              jahr={jahr}
              staetten={staetten}
              pending={pending}
              onSubmit={(body) => mutate(() => getBrowserApi().api.v1.kalender.regeln.post(body), "Regel gespeichert.")}
            />
          ) : dialog?.art === "ende" ? (
            <EndeForm
              regel={dialog.regel}
              pending={pending}
              onSubmit={(bis) =>
                mutate(
                  () => getBrowserApi().api.v1.kalender.regeln({ id: dialog.regel.id }).patch({ bis }),
                  "Regel beendet.",
                )
              }
            />
          ) : dialog?.art === "ausnahme" ? (
            <AusnahmeForm ab={dialog.ab} staetten={staetten} pending={pending} onSubmit={addAusnahme} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DayOption({ children, ...props }: { children: ReactNode; disabled: boolean; onClick: () => void }) {
  return (
    <Popover.Close asChild>
      <button
        type="button"
        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent-subtle disabled:opacity-50"
        {...props}
      >
        {children}
      </button>
    </Popover.Close>
  );
}

function Legend({
  color,
  className,
  label,
  children,
}: {
  color?: string;
  className?: string;
  label: string;
  children: number;
}) {
  if (!children) return null;
  return (
    <li className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={cn("size-2.5 shrink-0 rounded-[3px] border border-border", className)}
        style={color ? { backgroundColor: color, borderColor: color } : undefined}
      />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      <span className="font-mono tabular-nums">{children}</span>
    </li>
  );
}

function AddMenu({
  locked,
  onTriggerClick,
  onSelect,
}: {
  locked: boolean;
  onTriggerClick: (event: SyntheticEvent<HTMLElement>) => void;
  onSelect: (art: "regel" | "ausnahme" | "beleg") => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild onClick={onTriggerClick}>
        <Button type="button" size="icon" aria-label="Hinzufügen" disabled={locked}>
          <Plus aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          role="menu"
          aria-label="Hinzufügen"
          align="end"
          sideOffset={6}
          className="z-50 grid w-72 gap-1 rounded-lg border bg-popover p-1.5 text-sm text-popover-foreground shadow-lg"
        >
          <MenuItem
            icon={<CalendarRange aria-hidden="true" className="size-4" />}
            title="Ausnahme"
            hint="Urlaub, Krankheit, Dienstreise oder ein abweichender Tag"
            onClick={() => onSelect("ausnahme")}
          />
          <MenuItem
            icon={<Repeat aria-hidden="true" className="size-4" />}
            title="Regel"
            hint="Feste Fahrt- oder Homeoffice-Tage je Woche"
            onClick={() => onSelect("regel")}
          />
          {locked ? null : (
            <MenuItem
              icon={<Receipt aria-hidden="true" className="size-4" />}
              title="Beleg"
              hint="Eintrag mit Datum, auf Wunsch mit Belegdatei"
              onClick={() => onSelect("beleg")}
            />
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MenuItem({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <Popover.Close asChild>
      <button
        type="button"
        role="menuitem"
        onClick={onClick}
        className="flex items-start gap-2.5 rounded-md p-2.5 text-left hover:bg-accent-subtle"
      >
        <span className="mt-0.5 text-accent">{icon}</span>
        <span className="grid">
          {title}
          <small className="text-xs text-muted-foreground">{hint}</small>
        </span>
      </button>
    </Popover.Close>
  );
}

function StaetteSelect({ staetten, id }: { staetten: Staette[]; id: string }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>Tätigkeitsstätte</FieldLabel>
      <select id={id} name="staette_id" required className={selectClass}>
        {staetten.map((staette) => (
          <option key={staette.id} value={staette.id}>
            {staette.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function RegelForm({
  jahr,
  staetten,
  pending,
  onSubmit,
}: {
  jahr: number;
  staetten: Staette[];
  pending: boolean;
  onSubmit: (body: Omit<GespeicherteRegel, "id">) => void;
}) {
  const [art, setArt] = useState<"fahrt" | "homeoffice">(staetten.length ? "fahrt" : "homeoffice");
  const [error, setError] = useState<string>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = TagesregelSchema.safeParse({
      art,
      staette_id: art === "fahrt" ? form.get("staette_id") : undefined,
      wochentage: form.getAll("wochentage").map(Number),
      alle_n_wochen: Number(form.get("alle_n_wochen")),
      ab: form.get("ab"),
      bis: form.get("bis") || undefined,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues.some(({ path }) => path[0] === "wochentage")
          ? "Wähl mindestens einen Wochentag."
          : "Prüf Start und Ende der Regel.",
      );
      return;
    }
    setError(undefined);
    onSubmit(parsed.data);
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Regel hinzufügen</DialogTitle>
        <DialogDescription>Feiertage und Ausnahmen gehen einer Regel immer vor.</DialogDescription>
      </DialogHeader>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Was passiert an diesen Tagen?</legend>
        {(["fahrt", "homeoffice"] as const).map((value) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="art"
              value={value}
              checked={art === value}
              disabled={value === "fahrt" && !staetten.length}
              onChange={() => setArt(value)}
            />
            {value === "fahrt" ? "Fahrt zur ersten Tätigkeitsstätte" : "Homeoffice"}
          </label>
        ))}
      </fieldset>
      {art === "fahrt" ? <StaetteSelect staetten={staetten} id="regel-staette" /> : null}
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Wochentage</legend>
        <div className="flex flex-wrap gap-1.5">
          {WOCHENTAGE.map((day, index) => (
            <label
              key={day}
              className="flex h-9 w-11 cursor-pointer items-center justify-center rounded-md border text-sm has-checked:border-accent has-checked:bg-accent-subtle has-checked:font-semibold"
            >
              <input type="checkbox" name="wochentage" value={index + 1} className="sr-only" />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      <Field>
        <FieldLabel htmlFor="regel-rhythmus">Rhythmus</FieldLabel>
        <select id="regel-rhythmus" name="alle_n_wochen" defaultValue="1" className={selectClass}>
          <option value="1">Jede Woche</option>
          <option value="2">Alle 2 Wochen</option>
          <option value="3">Alle 3 Wochen</option>
          <option value="4">Alle 4 Wochen</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="regel-ab">Ab</FieldLabel>
          <Input id="regel-ab" name="ab" type="date" required defaultValue={`${jahr}-01-01`} className="h-9" />
        </Field>
        <Field>
          <FieldLabel htmlFor="regel-bis">Bis (optional)</FieldLabel>
          <Input id="regel-bis" name="bis" type="date" className="h-9" />
        </Field>
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
      <Button type="submit" disabled={pending}>
        Regel speichern
      </Button>
    </form>
  );
}

function EndeForm({
  regel,
  pending,
  onSubmit,
}: {
  regel: GespeicherteRegel;
  pending: boolean;
  onSubmit: (bis: string) => void;
}) {
  const [error, setError] = useState<string>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const bis = String(new FormData(event.currentTarget).get("bis") ?? "");
    if (!bis || bis < regel.ab || (regel.bis && bis >= regel.bis)) {
      setError("Das Ende muss nach dem Start und vor dem bisherigen Ende liegen.");
      return;
    }
    setError(undefined);
    onSubmit(bis);
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Regel beenden</DialogTitle>
        <DialogDescription>
          Ab dem Folgetag gilt die Regel nicht mehr. Übermittelte Jahre bleiben unverändert.
        </DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="regel-ende">Letzter Tag</FieldLabel>
        <Input id="regel-ende" name="bis" type="date" required min={regel.ab} className="h-9" />
      </Field>
      {error ? <FieldError>{error}</FieldError> : null}
      <Button type="submit" disabled={pending}>
        Regel beenden
      </Button>
    </form>
  );
}

function AusnahmeForm({
  ab,
  staetten,
  pending,
  onSubmit,
}: {
  ab: string;
  staetten: Staette[];
  pending: boolean;
  onSubmit: (body: Omit<GespeicherteAusnahme, "id">) => void;
}) {
  const [art, setArt] = useState<Ausnahmeart>("urlaub");
  const [error, setError] = useState<string>();
  const arten = AUSNAHME_ARTEN.filter((value) => value !== "fahrt" || staetten.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = AusnahmeSchema.safeParse({
      art,
      staette_id: art === "fahrt" ? form.get("staette_id") : undefined,
      ab: form.get("ab"),
      bis: form.get("bis"),
    });
    if (!parsed.success) {
      setError("Das Ende darf nicht vor dem Beginn liegen.");
      return;
    }
    setError(undefined);
    onSubmit(parsed.data);
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Ausnahme eintragen</DialogTitle>
        <DialogDescription>Gilt für jeden Tag im Zeitraum, auch über Regeln und Feiertage hinweg.</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="ausnahme-art">Art</FieldLabel>
        <select
          id="ausnahme-art"
          value={art}
          onChange={(event) => setArt(event.target.value as Ausnahmeart)}
          className={selectClass}
        >
          {arten.map((value) => (
            <option key={value} value={value}>
              {value === "fahrt" ? "Fahrt zur ersten Tätigkeitsstätte" : ART_LABELS[value]}
            </option>
          ))}
        </select>
      </Field>
      {art === "fahrt" ? <StaetteSelect staetten={staetten} id="ausnahme-staette" /> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="ausnahme-ab">Von</FieldLabel>
          <Input id="ausnahme-ab" name="ab" type="date" required defaultValue={ab} className="h-9" />
        </Field>
        <Field>
          <FieldLabel htmlFor="ausnahme-bis">Bis</FieldLabel>
          <Input id="ausnahme-bis" name="bis" type="date" required defaultValue={ab} className="h-9" />
        </Field>
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
      <Button type="submit" disabled={pending}>
        Ausnahme speichern
      </Button>
    </form>
  );
}
