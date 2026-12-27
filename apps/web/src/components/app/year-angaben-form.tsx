"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { YearAngabenSchema, type YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { parseEuro } from "@tax-tracker/shared/euro";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useState } from "react";
import { get, type Control, type UseFormRegisterReturn, useController, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getBrowserApi } from "@/lib/api-client";
import { formatAmount } from "@/lib/format";
import { errorMessage } from "./certificate-upload";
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

function YearAmount({
  control,
  name,
  label,
  error,
  children,
}: {
  control: Control<YearAngaben>;
  name: "kap.sparer_pb_nicht_erklaert_cent" | "krypto_ausserhalb_frist_cent";
  label: string;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  const {
    field: { ref, value, onBlur, onChange },
    fieldState,
  } = useController({ control, name });
  const [text, setText] = useState<string>();
  const message = fieldState.error ? "Gib einen gültigen, nicht negativen Euro-Betrag ein." : error;
  return (
    <Field data-invalid={Boolean(message)} className="mt-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        ref={ref}
        inputMode="decimal"
        placeholder={name === "kap.sparer_pb_nicht_erklaert_cent" ? "0,00" : undefined}
        value={text ?? (value === undefined ? "" : formatAmount(value / 100))}
        aria-invalid={Boolean(message)}
        aria-describedby={message ? `${id}-error` : `${id}-hint`}
        onBlur={() => {
          onBlur();
          if (value === undefined || value >= 0) setText(undefined);
        }}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          try {
            onChange(raw.trim() ? parseEuro(raw) : undefined);
          } catch {
            onChange(-1);
          }
        }}
      />
      {message ? (
        <FieldError id={`${id}-error`}>{message}</FieldError>
      ) : (
        <FieldDescription id={`${id}-hint`}>{children}</FieldDescription>
      )}
    </Field>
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

  const submit = handleSubmit(async (values) => {
    const { data, error } = await getBrowserApi().api.v1.years({ jahr }).put(values);
    if (error || !data) {
      toast.error(errorMessage(error?.value, "Speichern fehlgeschlagen."));
      router.refresh();
      return;
    }
    reset(values);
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
          <YearAmount
            control={control}
            name="kap.sparer_pb_nicht_erklaert_cent"
            label="Genutzter Sparer-Pauschbetrag für nicht erklärte Kapitalerträge (€)"
            error={elsterError("kap.sparer_pb_nicht_erklaert_cent")}
          >
            Nur ausfüllen, wenn Kapitalerträge anderer Banken nicht erklärt werden (bei Günstigerprüfung 0 €).
          </YearAmount>
        </div>
        {jahr >= 2026 ? (
          <div className="grid gap-2 border-t pt-4">
            <p className="text-sm font-semibold">Anlage SO · Kryptowerte</p>
            <YearAmount
              control={control}
              name="krypto_ausserhalb_frist_cent"
              label="Summe der Verkaufspreise für Kryptowerte, die du länger als ein Jahr gehalten hast (€)"
              error={elsterError("krypto_ausserhalb_frist_cent")}
            >
              Wenn du {jahr} nur kürzer gehaltene Kryptowerte verkauft hast, trage 0 € ein. Ohne Verkäufe kannst du das
              Feld leer lassen.
            </YearAmount>
          </div>
        ) : null}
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
