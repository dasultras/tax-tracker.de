"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import { EntrySchema, HERKUNFT, type Entry } from "@tax-tracker/shared/contracts/entry";
import { arbeitsmittelGwg, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { type Resolver, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { DocumentPane } from "@/components/app/beleg-inspector";
import {
  ENTRY_FIELDS,
  ENTRY_LABELS,
  EntryField,
  SELECT_CLASS,
  TRAVEL_FIELDS,
  type StaettenOptions,
} from "@/components/app/entry-fields";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DialogClose } from "@/components/ui/dialog";
import { getBrowserApi } from "@/lib/api-client";
import { formatEuro } from "@/lib/format";

const resolveEntry: Resolver<Entry> = zodResolver(EntrySchema);
const sources = { beleg: "Vom Beleg", nutzer: "Von dir", geschaetzt: "Geschätzt" } as const;
const kinds = EntrySchema.options.map((schema) => schema.shape.kind.value);

export type EntryNav = { position: string; prev?: () => void; next?: () => void };

export function EntryForm({
  jahr,
  entry,
  documentId,
  documents,
  staetten,
  initialKind,
  nav,
  onSaved,
}: {
  jahr: SupportedTaxYear;
  entry?: Entry & { id: string };
  documentId?: string;
  documents: DocumentList["documents"] | null;
  staetten: StaettenOptions;
  initialKind: Entry["kind"];
  nav?: EntryNav;
  onSaved: (kind: Entry["kind"], next: boolean) => void;
}) {
  const router = useRouter();
  const travelModeId = useId();
  const [requestKey] = useState(() => (entry ? entry.idempotencyKey : crypto.randomUUID()));
  const [travelMode, setTravelMode] = useState<keyof typeof TRAVEL_FIELDS>(
    entry?.kind === "n.reise" && "km_gefahren" in entry.payload ? "kilometer" : "kosten",
  );

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Entry>({
    defaultValues: entry
      ? { ...entry, documentId: documentId ?? entry.documentId }
      : { kind: initialKind, herkunft: documentId ? "beleg" : "nutzer", documentId },
    resolver: (values, context, options) => {
      const meta = { via: entry?.via ?? "web", idempotencyKey: requestKey };
      let input: unknown = { ...values, ...meta };
      if (values.kind === "n.arbeitsmittel") {
        input = { ...values, ...meta, payload: { ...values.payload, beruflicher_anteil_pct: 100 as const } };
      } else if (values.kind === "n.homeoffice" && jahr === 2022) {
        const { kein_anderer_arbeitsplatz: _, ...payload } = values.payload;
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
      ? arbeitsmittelGwg(jahr, datum, { betrag_cent: betragCent, ust_pct: ustPct, ist_computer: istComputer === true })
      : undefined;
  const unsaved =
    Object.keys(dirtyFields).length > 0 ||
    (entry !== undefined && documentId !== undefined && documentId !== entry.documentId);
  const documentOptions = documents?.map(({ id, filename }) => [id, filename] as const) ?? [];
  if (currentDocumentId && !documentOptions.some(([id]) => id === currentDocumentId)) {
    documentOptions.push([currentDocumentId, "Verknüpfte Belegdatei"]);
  }

  const submit = (next: boolean) =>
    handleSubmit(
      async (values) => {
        const route = getBrowserApi().api.v1.years({ jahr }).entries;
        const result = entry ? await route({ id: entry.id }).put(values) : await route.post(values);
        if (result.error || !result.data) {
          if (result.error?.status === 409) {
            toast.error("Der Eintrag konnte wegen eines Konflikts nicht gespeichert werden.");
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

  return (
    <form
      noValidate
      onSubmit={submit(false)}
      onKeyDown={(event) => {
        if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          const go = event.key === "ArrowUp" ? nav?.prev : nav?.next;
          if (!go || unsaved) return;
          event.preventDefault();
          go();
        } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void submit(Boolean(nav?.next))();
        }
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:overflow-hidden">
        <div className="order-last flex flex-col border-t lg:order-first lg:overflow-y-auto lg:border-t-0 lg:border-r">
          <DocumentPane
            documentId={currentDocumentId}
            documents={documents}
            needed={herkunft === "beleg"}
            onChange={(id) => setValue("documentId", id, { shouldDirty: true })}
          />
        </div>
        <fieldset disabled={isSubmitting} className="min-w-0 px-5 py-4 lg:overflow-y-auto">
          <FieldGroup className="xl:grid-cols-2">
            <EntryField
              control={control}
              spec={{
                name: "kind",
                label: "Eintragsart",
                type: "select",
                options: kinds.map((value) => [value, ENTRY_LABELS[value]]),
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
                options: HERKUNFT.map((value) => [value, sources[value]]),
              }}
            />
            {documentOptions.length ? (
              <EntryField
                control={control}
                spec={{
                  name: "documentId",
                  label: "Belegdatei",
                  type: "select",
                  options: documentOptions,
                  optional: true,
                }}
              />
            ) : null}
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
            {kind === "n.reise" && !firmenwagen
              ? TRAVEL_FIELDS[travelMode].map((spec) => <EntryField key={spec.name} control={control} spec={spec} />)
              : null}
            {ENTRY_FIELDS[kind]
              .filter((spec) => !(jahr === 2022 && spec.name === "payload.kein_anderer_arbeitsplatz"))
              .map((spec) => (
                <EntryField
                  key={spec.name}
                  control={control}
                  spec={spec}
                  staetten={spec.name === "payload.staette_id" ? staetten : undefined}
                />
              ))}
            {gwg ? (
              <p role="status" className="text-sm text-muted-foreground xl:col-span-2">
                {istComputer === true
                  ? "Computer, Zubehör oder Software → Sofortabzug im Kaufjahr."
                  : `Netto ${formatEuro(gwg.nettoCent / 100)} ${gwg.sofort ? "≤" : ">"} GWG-Grenze ${formatEuro(gwg.grenzeCent / 100)} → ${gwg.sofort ? "Sofortabzug im Kaufjahr" : "Abschreibung über die Nutzungsdauer"}.`}
              </p>
            ) : null}
          </FieldGroup>
        </fieldset>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-3">
        {nav ? (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Vorheriger Beleg (Alt+↑)"
              disabled={!nav.prev || unsaved}
              onClick={nav.prev}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="font-mono text-xs tabular-nums">{nav.position}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Nächster Beleg (Alt+↓)"
              disabled={!nav.next || unsaved}
              onClick={nav.next}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
            {unsaved ? <span className="text-xs text-muted-foreground">Erst speichern oder abbrechen</span> : null}
          </div>
        ) : null}
        <FieldError className="basis-full">{errors.root?.message}</FieldError>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isSubmitting}>
              Abbrechen
            </Button>
          </DialogClose>
          {nav?.next ? (
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={submit(true)}>
              Speichern &amp; weiter
            </Button>
          ) : null}
          <Button type="submit" variant="accent" disabled={isSubmitting}>
            {isSubmitting ? "Wird gespeichert …" : "Eintrag speichern"}
          </Button>
        </div>
      </div>
    </form>
  );
}
