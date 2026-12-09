"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { YearAngabenSchema, type YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { parseEuro } from "@tax-tracker/shared/euro";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useState } from "react";
import { get, type UseFormRegisterReturn, useController, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getBrowserApi } from "@/lib/api-client";
import { formatAmount } from "@/lib/format";
import { SELECT_CLASS } from "./entry-fields";
import { recheckElster } from "./elster-recheck";
import type { ElsterError } from "./tax-year-data";

const ergaenzendOptions = {
  keine: "Keine",
  nicht_erklaerbar: "Sachverhalt passt in kein Formularfeld",
  abweichend: "Abweichende Rechtsauffassung",
  vertieft: "Sachverhalt soll vertieft geprüft werden",
  mehrere: "Mehrere Gründe",
} satisfies Record<YearAngaben["ergaenzend"], string>;

const checkboxGroups = [
  {
    title: "Anträge",
    fields: [
      ["antraege.spar_zulage", "Arbeitnehmer-Sparzulage beantragen"],
      ["antraege.kist_kap", "Kirchensteuer auf Kapitalerträge festsetzen lassen"],
      ["antraege.verlustfeststellung", "Verbleibenden Verlustvortrag feststellen lassen"],
    ],
  },
  {
    title: "Verluste",
    fields: [
      ["verlust.vortrag_festgestellt", "Verlustvortrag aus dem Vorjahr wurde festgestellt"],
      ["verlust.verzicht_ruecktrag_gesamt", "Auf den allgemeinen Verlustrücktrag verzichten"],
      ["verlust.verzicht_ruecktrag_so22", "Auf Rücktrag von Verlusten aus Leistungen verzichten (§ 22 Nr. 3 EStG)"],
      [
        "verlust.verzicht_ruecktrag_so23",
        "Auf Rücktrag von Verlusten aus privaten Veräußerungen verzichten (§ 23 EStG)",
      ],
    ],
  },
] as const;

function AngabeCheckbox({
  field,
  error,
  children,
}: {
  field: UseFormRegisterReturn;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-accent"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          {...field}
        />
        {children}
      </label>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

export function YearAngabenForm({
  jahr,
  angaben,
  locked,
  elsterErrors,
  focus,
}: {
  jahr: SupportedTaxYear;
  angaben: YearAngaben;
  locked: boolean;
  elsterErrors: Record<string, ElsterError>;
  focus?: string;
}) {
  const berufId = useId();
  const sppbNichtId = useId();
  const ergaenzendId = useId();
  const ergaenzendTextId = useId();
  const router = useRouter();
  const {
    control,
    register,
    handleSubmit,
    reset,
    unregister,
    setFocus,
    formState: { errors, dirtyFields, isDirty, isSubmitting },
  } = useForm({ defaultValues: angaben, resolver: zodResolver(YearAngabenSchema) });
  const elsterError = (name: string): string | undefined =>
    get(dirtyFields, name) ? undefined : elsterErrors[name]?.text;
  const berufError = errors.beruf ? "Gib deinen Beruf in einer Zeile ein." : elsterError("beruf");
  const ergaenzendTextError = errors.ergaenzend_text
    ? "Gib eine Erläuterung in einer Zeile ein."
    : elsterError("ergaenzend_text");

  useEffect(() => {
    // WHY: KAP group errors reference the section, which has no input of its own
    if (focus) setFocus((focus === "kap" ? "kap.guenstiger" : focus) as Parameters<typeof setFocus>[0]);
  }, [focus, setFocus]);
  const ergaenzend = useWatch({ control, name: "ergaenzend" });
  const sppbField = useController({ control, name: "kap.sparer_pb_nicht_erklaert_cent" });
  const { ref: sppbRef } = sppbField.field;
  const sppbError = sppbField.fieldState.error
    ? "Gib einen nicht negativen Euro-Betrag ein."
    : elsterError("kap.sparer_pb_nicht_erklaert_cent");
  const [sppbText, setSppbText] = useState(
    angaben.kap.sparer_pb_nicht_erklaert_cent === undefined
      ? ""
      : formatAmount(angaben.kap.sparer_pb_nicht_erklaert_cent / 100),
  );

  const submit = handleSubmit(async (values) => {
    const { data, error } = await getBrowserApi().api.v1.years({ jahr }).put(values);
    if (error || !data) {
      toast.error(error?.status === 409 ? "Das Steuerjahr wurde inzwischen übermittelt." : "Speichern fehlgeschlagen.");
      router.refresh();
      return;
    }
    reset(values);
    setSppbText(
      values.kap.sparer_pb_nicht_erklaert_cent === undefined
        ? ""
        : formatAmount(values.kap.sparer_pb_nicht_erklaert_cent / 100),
    );
    toast.success("Jahresangaben gespeichert.");
    if (Object.values(elsterErrors).some(({ eric }) => eric)) await recheckElster(jahr);
    router.refresh();
  });

  return (
    <form onSubmit={submit} noValidate className="mt-4">
      <fieldset disabled={locked || isSubmitting} className="grid gap-4">
        <Field data-invalid={Boolean(berufError)}>
          <FieldLabel htmlFor={berufId}>Beruf</FieldLabel>
          <Input
            id={berufId}
            maxLength={25}
            aria-invalid={Boolean(berufError)}
            aria-describedby={berufError ? `${berufId}-error` : undefined}
            {...register("beruf")}
          />
          <FieldError id={`${berufId}-error`}>{berufError}</FieldError>
        </Field>
        <AngabeCheckbox field={register("elstam_freibetrag")} error={elsterError("elstam_freibetrag")}>
          ELStAM-Freibetrag (z. B. für Werbungskosten) eingetragen
        </AngabeCheckbox>
        <AngabeCheckbox field={register("belege_nachgereicht")} error={elsterError("belege_nachgereicht")}>
          Belege werden nachgereicht
        </AngabeCheckbox>
        <div className="grid gap-2 border-t pt-4">
          <p className="text-sm font-semibold">Anlage KAP</p>
          <FieldError>{elsterError("kap")}</FieldError>
          <AngabeCheckbox field={register("kap.guenstiger")} error={elsterError("kap.guenstiger")}>
            Günstigerprüfung beantragen
          </AngabeCheckbox>
          <AngabeCheckbox field={register("kap.ueberpruefung")} error={elsterError("kap.ueberpruefung")}>
            Überprüfung des Steuereinbehalts beantragen
          </AngabeCheckbox>
          <Field data-invalid={Boolean(sppbError)} className="mt-1">
            <FieldLabel htmlFor={sppbNichtId}>
              Genutzter Sparer-Pauschbetrag für nicht erklärte Kapitalerträge (€)
            </FieldLabel>
            <Input
              id={sppbNichtId}
              ref={sppbRef}
              inputMode="decimal"
              placeholder="0,00"
              value={sppbText}
              aria-invalid={Boolean(sppbError)}
              aria-describedby={sppbError ? `${sppbNichtId}-error` : `${sppbNichtId}-hint`}
              onBlur={sppbField.field.onBlur}
              onChange={(event) => {
                const raw = event.target.value;
                setSppbText(raw);
                if (!raw.trim()) {
                  sppbField.field.onChange(undefined);
                  return;
                }
                try {
                  sppbField.field.onChange(parseEuro(raw));
                } catch {
                  sppbField.field.onChange(-1);
                }
              }}
            />
            {sppbError ? (
              <FieldError id={`${sppbNichtId}-error`}>{sppbError}</FieldError>
            ) : (
              <FieldDescription id={`${sppbNichtId}-hint`}>
                Nur ausfüllen, wenn Kapitalerträge anderer Banken nicht erklärt werden (bei Günstigerprüfung 0 €).
              </FieldDescription>
            )}
          </Field>
          <p className="text-xs text-muted-foreground">
            Die Günstigerprüfung lohnt sich meist, wenn dein persönlicher Steuersatz unter 25 % liegt.
          </p>
        </div>
        {checkboxGroups.map(({ title, fields }) => (
          <div key={title} role="group" aria-label={title} className="grid gap-2 border-t pt-4">
            <p className="text-sm font-semibold">{title}</p>
            {fields.map(([name, label]) => (
              <AngabeCheckbox key={name} field={register(name)} error={elsterError(name)}>
                {label}
              </AngabeCheckbox>
            ))}
          </div>
        ))}
        <div className="grid gap-2 border-t pt-4">
          <Field>
            <FieldLabel htmlFor={ergaenzendId}>Ergänzende Angaben</FieldLabel>
            <select
              id={ergaenzendId}
              className={SELECT_CLASS}
              aria-invalid={Boolean(elsterError("ergaenzend"))}
              aria-describedby={elsterError("ergaenzend") ? `${ergaenzendId}-error` : undefined}
              {...register("ergaenzend", {
                onChange: (event) => {
                  if (event.target.value === "keine") unregister("ergaenzend_text");
                },
              })}
            >
              {Object.entries(ergaenzendOptions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <FieldError id={`${ergaenzendId}-error`}>{elsterError("ergaenzend")}</FieldError>
          </Field>
          {ergaenzend !== "keine" ? (
            <Field data-invalid={Boolean(ergaenzendTextError)}>
              <FieldLabel htmlFor={ergaenzendTextId}>Erläuterung</FieldLabel>
              <Input
                id={ergaenzendTextId}
                maxLength={999}
                required
                aria-invalid={Boolean(ergaenzendTextError)}
                aria-describedby={ergaenzendTextError ? `${ergaenzendTextId}-error` : undefined}
                {...register("ergaenzend_text", {
                  setValueAs: (value: unknown) => (typeof value === "string" ? value.trim() || undefined : undefined),
                })}
              />
              <FieldError id={`${ergaenzendTextId}-error`}>{ergaenzendTextError}</FieldError>
            </Field>
          ) : null}
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={!isDirty || isSubmitting || locked}
          className="justify-self-start"
        >
          {isSubmitting ? "Wird gespeichert …" : "Jahresangaben speichern"}
        </Button>
      </fieldset>
    </form>
  );
}
