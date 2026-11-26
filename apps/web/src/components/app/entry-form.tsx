"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import { EntrySchema, HERKUNFT, type Entry } from "@tax-tracker/shared/contracts/entry";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { type Resolver, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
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
import { SheetClose } from "@/components/ui/sheet";
import { getBrowserApi } from "@/lib/api-client";

const resolveEntry: Resolver<Entry> = zodResolver(EntrySchema);
const sources = { beleg: "Vom Beleg", nutzer: "Von dir", geschaetzt: "Geschätzt" } as const;
const kinds = EntrySchema.options.map((schema) => schema.shape.kind.value);

export function EntryForm({
  jahr,
  entry,
  documents,
  staetten,
  initialKind,
  onSaved,
}: {
  jahr: SupportedTaxYear;
  entry?: Entry & { id: string };
  documents: DocumentList["documents"] | null;
  staetten: StaettenOptions;
  initialKind: Entry["kind"];
  onSaved: (kind: Entry["kind"]) => void;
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
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<Entry>({
    defaultValues: entry ?? { kind: initialKind, herkunft: "nutzer" },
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
  const documentOptions = documents?.map(({ id, filename }) => [id, filename] as const) ?? [];
  if (entry?.documentId && !documentOptions.some(([id]) => id === entry.documentId)) {
    documentOptions.push([entry.documentId, "Verknüpfte Belegdatei"]);
  }

  const submit = handleSubmit(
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
      onSaved(result.data.kind);
    },
    () => setError("root", { message: "Prüfe die markierten Felder." }),
  );

  return (
    <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-3">
      <fieldset disabled={isSubmitting} className="min-h-0 flex-1 overflow-y-auto px-5 pb-2">
        <FieldGroup>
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
        </FieldGroup>
      </fieldset>
      <div className="border-t px-5 py-4">
        <FieldError className="mb-2">{errors.root?.message}</FieldError>
        <div className="flex justify-end gap-2">
          <SheetClose asChild>
            <Button type="button" variant="outline" disabled={isSubmitting}>
              Abbrechen
            </Button>
          </SheetClose>
          <Button type="submit" variant="accent" disabled={isSubmitting}>
            {isSubmitting ? "Wird gespeichert …" : "Eintrag speichern"}
          </Button>
        </div>
      </div>
    </form>
  );
}
