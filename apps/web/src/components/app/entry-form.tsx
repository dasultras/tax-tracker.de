"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import { EntrySchema, HERKUNFT, HERKUNFT_EINGABE, type Entry } from "@tax-tracker/shared/contracts/entry";
import type { CommuteDistance } from "@tax-tracker/shared/contracts/profile";
import { arbeitsmittelGwg, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { CalendarRange, ChevronDown, CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { get, type Resolver, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { commuteKm, wohnortAmDatum, type WohnortOption } from "@/components/app/profile-values";
import { DocumentPane } from "@/components/app/beleg-inspector";
import {
  ENTRY_FIELDS,
  EntryField,
  type EntryFieldSpec,
  SELECT_CLASS,
  TRAVEL_FIELDS,
  wohnortField,
  type StaettenOptions,
} from "@/components/app/entry-fields";
import type { EntryRow } from "@/components/app/tax-year-data";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { getBrowserApi } from "@/lib/api-client";
import { formatEuro, plural } from "@/lib/format";
import { randomId } from "@/lib/utils";

const resolveEntry: Resolver<Entry> = zodResolver(EntrySchema);
const sources = {
  beleg: "Vom Beleg",
  nutzer: "Von dir",
  geschaetzt: "Geschätzt",
  edaten: "Von ELSTER",
} satisfies Record<Entry["herkunft"], string>;
const ENTRY_HEAD_FIELDS = ["kind", "titel", "datum", "herkunft", "documentId"] as const;

export type EntryNav = { position: string; prev?: () => void; next?: () => void };

export function confirmEntryClose(unsaved: boolean) {
  return !unsaved || window.confirm("Ungespeicherte Änderungen verwerfen?");
}

export function EntryForm({
  jahr,
  entry: initialEntry,
  documentId,
  locked = false,
  documents,
  commuteDistances,
  wohnorte,
  staetten,
  initialKind,
  initialDatum,
  nav,
  onSaved,
  onUnsavedChange,
}: {
  jahr: SupportedTaxYear;
  entry?: EntryRow;
  documentId?: string;
  locked?: boolean;
  documents: DocumentList["documents"] | null;
  commuteDistances: CommuteDistance[];
  wohnorte: readonly WohnortOption[];
  staetten: StaettenOptions;
  initialKind: Entry["kind"];
  initialDatum?: string;
  nav?: EntryNav;
  onSaved: (kind: Entry["kind"], next: boolean) => void;
  onUnsavedChange?: (unsaved: boolean) => void;
}) {
  const router = useRouter();
  const travelModeId = useId();
  const [entry] = useState(initialEntry);
  const [requestKey] = useState(() => (entry ? entry.idempotencyKey : randomId()));
  const [initialTravelMode] = useState<keyof typeof TRAVEL_FIELDS>(
    entry?.kind === "n.reise" && "km_gefahren" in entry.payload ? "kilometer" : "kosten",
  );
  const [travelMode, setTravelMode] = useState(initialTravelMode);
  const [homeManual, setHomeManual] = useState(false);
  const previousHome = entry?.kind === "n.wege" ? entry.payload.wohnort_id : undefined;
  const [resetKey, setResetKey] = useState(0);

  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    getValues,
    getFieldState,
    reset,
    resetField,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Entry>({
    defaultValues: entry
      ? entry
      : { kind: initialKind, herkunft: documentId ? "beleg" : "nutzer", documentId, datum: initialDatum },
    resolver: (values, context, options) => {
      const meta = { via: entry?.via ?? "web", idempotencyKey: requestKey };
      let input: unknown = { ...values, ...meta };
      if (values.kind === "n.wege") {
        const id = homeManual
          ? values.payload?.wohnort_id
          : entry?.kind === "n.wege"
            ? previousHome
            : wohnortAmDatum(wohnorte, values.datum);
        if (!id && wohnorte.length)
          return {
            values: {},
            errors: { payload: { wohnort_id: { type: "required", message: "Wähle einen Wohnort." } } },
          };
        input = { ...values, ...meta, payload: { ...values.payload, wohnort_id: id } };
      } else if (values.kind === "n.arbeitsmittel") {
        input = { ...values, ...meta, payload: { ...values.payload, beruflicher_anteil_pct: 100 as const } };
      } else if (values.kind === "n.homeoffice" && jahr === 2022) {
        const { kein_anderer_arbeitsplatz: _, ...payload } = values.payload ?? {};
        input = { ...values, ...meta, payload };
      } else if (values.kind === "n.reise" && values.payload?.firmenwagen) {
        const { tage, uebernachtung_cent, reisenebenkosten_cent, erstattung_cent } = values.payload;
        input = {
          ...values,
          ...meta,
          payload: { tage, uebernachtung_cent, reisenebenkosten_cent, erstattung_cent, firmenwagen: true as const },
        };
      } else if (values.kind === "offen") {
        input = { ...values, ...meta, payload: values.payload ?? {} };
      }
      return resolveEntry(input as Entry, context, options);
    },
    shouldUnregister: true,
  });
  const kind = useWatch({ control, name: "kind" }) ?? initialKind;
  const firmenwagen = useWatch({ control, name: "payload.firmenwagen" }) === true;
  register("documentId");
  const currentDocumentId = useWatch({ control, name: "documentId" });
  const herkunft = useWatch({ control, name: "herkunft" });
  const [betragCent, ustPct, istComputer, datum] = useWatch({
    control,
    name: ["payload.betrag_cent", "payload.ust_pct", "payload.ist_computer", "datum"],
  });
  const gwg =
    kind === "n.arbeitsmittel" &&
    typeof betragCent === "number" &&
    Number.isFinite(betragCent) &&
    typeof ustPct === "number"
      ? {
          ...arbeitsmittelGwg(jahr, datum, {
            betrag_cent: betragCent,
            ust_pct: ustPct,
            ist_computer: istComputer === true,
          }),
          bruttoCent: betragCent,
        }
      : undefined;
  const [staetteId, wohnortId] = useWatch({
    control,
    name: ["payload.staette_id", "payload.wohnort_id"],
  });
  const kmSource = useRef<"manual" | "automatic" | null>(null);
  const editingRoute = entry?.kind === "n.wege";
  const defaultWohnort = editingRoute ? previousHome : wohnortAmDatum(wohnorte, datum);
  const missingHome = previousHome && !wohnorte.some((row) => row.id === previousHome);
  const showHome =
    kind === "n.wege" &&
    (wohnorte.length > 1 || missingHome || (wohnorte.length > 0 && (!defaultWohnort || homeManual)));
  useEffect(() => {
    if (showHome && !homeManual && getValues("payload.wohnort_id") !== defaultWohnort)
      setValue("payload.wohnort_id", defaultWohnort);
  }, [homeManual, showHome, defaultWohnort, getValues, setValue]);
  const suggestedKm = commuteKm(commuteDistances, staetteId, homeManual ? wohnortId : defaultWohnort);
  useEffect(() => {
    if (editingRoute) return;
    if (kind !== "n.wege") {
      kmSource.current = null;
      return;
    }
    if (kmSource.current === "manual") return;
    if (suggestedKm !== undefined && suggestedKm > 0) {
      kmSource.current = "automatic";
      setValue("payload.km", suggestedKm, { shouldDirty: true, shouldValidate: true });
    } else if (kmSource.current === "automatic") {
      kmSource.current = null;
      resetField("payload.km");
    }
  }, [editingRoute, kind, suggestedKm, setValue, resetField]);
  const fields: EntryFieldSpec[] = [
    ...(kind === "n.reise" && !firmenwagen ? TRAVEL_FIELDS[travelMode] : []),
    ...(showHome ? [wohnortField(wohnorte, previousHome)] : []),
    ...ENTRY_FIELDS[kind].filter((spec) => !(jahr === 2022 && spec.name === "payload.kein_anderer_arbeitsplatz")),
  ];
  const changed =
    [...ENTRY_HEAD_FIELDS, ...fields.map((spec) => spec.name)].filter((name) => get(dirtyFields, name) === true)
      .length + (kind === "n.reise" && !firmenwagen && travelMode !== initialTravelMode ? 1 : 0);
  const unsaved = !locked && changed > 0;
  const assigned = useRef(false);
  useEffect(() => {
    if (assigned.current || !entry || !documentId || documentId === entry.documentId) return;
    assigned.current = true;
    setValue("documentId", documentId, { shouldDirty: true });
  }, [entry, documentId, setValue]);
  useEffect(() => onUnsavedChange?.(unsaved), [onUnsavedChange, unsaved]);
  const submit = (next: boolean) =>
    handleSubmit(
      async (values) => {
        const route = getBrowserApi().api.v1.years({ jahr }).entries;
        const result = entry
          ? await route({ id: entry.id }).put(values, {
              headers: { "x-expected-updated-at": entry.updatedAt },
            })
          : await route.post(values);
        if (result.error || !result.data) {
          if (result.error?.status === 409) {
            toast.error("Der Eintrag konnte wegen eines Konflikts nicht gespeichert werden. Öffne ihn erneut.");
            router.refresh();
          } else {
            toast.error("Der Eintrag konnte nicht gespeichert werden.");
          }
          return;
        }
        toast.success("Eintrag gespeichert.");
        onSaved(result.data.kind, next);
      },
      () => setError("root", { message: "Prüfe die markierten Felder." }),
    );

  const sections: { title: string; specs: EntryFieldSpec[] }[] = [];
  for (const spec of fields) {
    const title = spec.section ?? "Angaben";
    const last = sections.at(-1);
    if (last?.title === title) last.specs.push(spec);
    else sections.push({ title, specs: [spec] });
  }
  const field = (spec: EntryFieldSpec) => (
    <EntryField
      key={spec.name}
      control={control}
      spec={spec}
      onUserChange={
        spec.name === "payload.km"
          ? () => {
              kmSource.current = "manual";
            }
          : spec.name === "payload.wohnort_id"
            ? () => {
                setHomeManual(true);
              }
            : undefined
      }
      staetten={spec.name === "payload.staette_id" ? staetten : undefined}
    />
  );

  return (
    <form
      noValidate
      onSubmit={locked ? (event) => event.preventDefault() : submit(false)}
      onKeyDown={(event) => {
        if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          const go = event.key === "ArrowUp" ? nav?.prev : nav?.next;
          if (!go || unsaved) return;
          event.preventDefault();
          go();
        } else if (!locked && event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void submit(Boolean(nav?.next))();
        }
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:overflow-hidden">
        <div className="order-last flex flex-col border-t lg:order-first lg:overflow-y-auto lg:border-t-0 lg:border-r">
          <DocumentPane
            documentId={currentDocumentId}
            documents={documents}
            needed={herkunft === "beleg"}
            onChange={locked ? undefined : (id) => setValue("documentId", id, { shouldDirty: true })}
          />
        </div>
        <fieldset
          key={resetKey}
          disabled={locked || isSubmitting}
          className={cn(
            "flex min-w-0 flex-col gap-6 px-6 py-5 lg:overflow-y-auto",
            locked &&
              "group/locked [&_:is(input,select):disabled]:border-border [&_:is(input,select):disabled]:bg-muted/50 [&_:is(input,select):disabled]:text-foreground [&_:is(input,select):disabled]:opacity-100 [&_select]:appearance-none",
          )}
        >
          <FormSection title="Eintrag">
            <EntryField
              control={control}
              onUserChange={() => setHomeManual(false)}
              spec={{
                name: "kind",
                label: "Eintragsart",
                type: "kind",
              }}
            />
            <EntryField control={control} spec={{ name: "titel", label: "Titel", type: "text" }} />
            <EntryField
              control={control}
              spec={{
                name: "datum",
                label: kind === "n.arbeitsmittel" ? "Kaufdatum" : "Datum",
                type: "date",
                optional: kind !== "n.arbeitsmittel",
              }}
            />
            <EntryField
              control={control}
              spec={{
                name: "herkunft",
                label: "Herkunft",
                type: "select",
                options: (entry?.herkunft === "edaten" ? HERKUNFT : HERKUNFT_EINGABE).map((value) => [
                  value,
                  sources[value],
                ]),
              }}
            />
          </FormSection>
          {kind === "n.reise" && !firmenwagen ? (
            <Field>
              <FieldLabel htmlFor={travelModeId}>Fahrt erfassen nach</FieldLabel>
              <select
                id={travelModeId}
                className={SELECT_CLASS}
                value={travelMode}
                onChange={(event) => {
                  clearErrors();
                  setTravelMode(event.target.value === "kilometer" ? "kilometer" : "kosten");
                }}
              >
                <option value="kosten">Fahrtkosten</option>
                <option value="kilometer">Gefahrenen Kilometern</option>
              </select>
            </Field>
          ) : null}
          {sections.map(({ title, specs }) =>
            title !== "Angaben" && specs.every((spec) => spec.optional) ? (
              <details
                key={title}
                open={specs.some((spec) => getValues(spec.name) !== undefined || getFieldState(spec.name).invalid)}
                className="group rounded-xl border border-dashed border-muted-foreground/50"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3.5 text-sm font-semibold text-muted-foreground">
                  <span>
                    {title} · <span className="font-mono font-medium">{specs.map((spec) => spec.nr).join(", ")}</span>
                  </span>
                  <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className={cn(SECTION_GRID, "px-3.5 pb-3.5")}>{specs.map(field)}</div>
              </details>
            ) : (
              <FormSection key={title} title={title}>
                {specs.map(field)}
              </FormSection>
            ),
          )}
          {gwg ? (
            <div
              role="status"
              aria-label="GWG-Prüfung"
              className="flex flex-col gap-2 rounded-xl border bg-muted/40 px-4 py-3.5 text-sm"
            >
              {istComputer === true ? null : (
                <>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Netto (ohne {ustPct} % USt)</span>
                    <span className="font-mono tabular-nums">{formatEuro(gwg.nettoCent / 100)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">GWG-Grenze netto</span>
                    <span className="font-mono tabular-nums">{formatEuro(gwg.grenzeCent / 100)}</span>
                  </div>
                </>
              )}
              <div
                className={cn(
                  "flex justify-between gap-3 font-bold",
                  istComputer !== true && "border-t pt-2",
                  gwg.sofort ? "text-success" : "text-warning",
                )}
              >
                <span className="inline-flex items-center gap-1.5">
                  {gwg.sofort ? (
                    <CircleCheck aria-hidden="true" className="size-4" />
                  ) : (
                    <CalendarRange aria-hidden="true" className="size-4" />
                  )}
                  {istComputer === true
                    ? "Computer oder Software: Sofortabzug im Kaufjahr"
                    : gwg.sofort
                      ? "Sofortabzug im Kaufjahr"
                      : "Abschreibung über die Nutzungsdauer"}
                </span>
                {gwg.sofort ? <span className="font-mono tabular-nums">{formatEuro(gwg.bruttoCent / 100)}</span> : null}
              </div>
            </div>
          ) : null}
        </fieldset>
      </div>
      {!locked && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-5 py-3 transition-colors",
            unsaved && "border-foreground bg-foreground text-background",
          )}
        >
          {unsaved ? (
            <p role="status" className="flex min-w-48 flex-1 items-center gap-2.5 text-sm">
              <span aria-hidden="true" className="size-2 rounded-full bg-accent-subtle" />
              <span className="font-semibold">{plural(changed, "Feld", "Felder")} geändert</span>
            </p>
          ) : (
            <p className="min-w-48 flex-1 text-xs text-muted-foreground">
              Speichern · <kbd className="font-mono">Strg+Enter</kbd>
            </p>
          )}
          <FieldError className="basis-full">{errors.root?.message}</FieldError>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={isSubmitting || !unsaved}
              className={cn(unsaved && "text-background hover:bg-background/15 hover:text-background")}
              onClick={() => {
                setHomeManual(false);
                kmSource.current = null;
                reset();
                setTravelMode(initialTravelMode);
                setResetKey(resetKey + 1);
              }}
            >
              Verwerfen
            </Button>
            {nav?.next ? (
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                className={cn(
                  unsaved &&
                    "border-background/30 bg-transparent text-background hover:bg-background/15 hover:text-background",
                )}
                onClick={submit(true)}
              >
                Speichern &amp; weiter
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="accent"
              disabled={isSubmitting}
              className={cn(unsaved && "bg-background text-foreground hover:bg-background/90")}
            >
              {isSubmitting ? "Wird gespeichert …" : "Eintrag speichern"}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

const SECTION_GRID = "grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-x-4 gap-y-3";

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[11px] font-bold tracking-[0.06em] text-muted-foreground uppercase">{title}</h3>
      <div className={SECTION_GRID}>{children}</div>
    </section>
  );
}
