"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { YearAngabenSchema, type YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getBrowserApi } from "@/lib/api-client";

export function YearAngabenForm({
  jahr,
  angaben,
  locked,
}: {
  jahr: SupportedTaxYear;
  angaben: YearAngaben;
  locked: boolean;
}) {
  const berufId = useId();
  const router = useRouter();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm({ defaultValues: angaben, resolver: zodResolver(YearAngabenSchema) });

  const submit = handleSubmit(async (values) => {
    const { data, error } = await getBrowserApi().api.v1.years({ jahr }).put(values);
    if (error || !data) {
      toast.error(error?.status === 409 ? "Das Steuerjahr wurde inzwischen übermittelt." : "Speichern fehlgeschlagen.");
      router.refresh();
      return;
    }
    reset(values);
    toast.success("Jahresangaben gespeichert.");
    router.refresh();
  });

  return (
    <form onSubmit={submit} noValidate className="mt-4">
      <fieldset disabled={locked || isSubmitting} className="grid gap-4">
        <Field data-invalid={Boolean(errors.beruf)}>
          <FieldLabel htmlFor={berufId}>Beruf</FieldLabel>
          <Input
            id={berufId}
            maxLength={25}
            aria-invalid={Boolean(errors.beruf)}
            aria-describedby={errors.beruf ? `${berufId}-error` : undefined}
            {...register("beruf")}
          />
          {errors.beruf ? <FieldError id={`${berufId}-error`}>Gib deinen Beruf in einer Zeile ein.</FieldError> : null}
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-accent" {...register("elstam_freibetrag")} />
          Freibetrag in den ELStAM eingetragen
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-accent" {...register("belege_nachgereicht")} />
          Belege werden nachgereicht
        </label>
        <div className="grid gap-2 border-t pt-4">
          <p className="text-sm font-semibold">Anlage KAP</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-accent" {...register("kap.guenstiger")} />
            Günstigerprüfung beantragen
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-accent" {...register("kap.ueberpruefung")} />
            Überprüfung des Steuereinbehalts beantragen
          </label>
          <p className="text-xs text-muted-foreground">
            Die Günstigerprüfung lohnt sich meist, wenn dein persönlicher Steuersatz unter 25 % liegt.
          </p>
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
