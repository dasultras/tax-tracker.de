import { treaty } from "@elysia/eden";
import type { App } from "@tax-tracker/api";
import { parseEnv } from "@tax-tracker/shared/env";
import type { TaxRef } from "@tax-tracker/shared/steuer/berechne";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { selectedTaxYear, TAX_YEAR_COOKIE } from "@/components/app/tax-year";

const yearApi = treaty<App>(parseEnv(process.env).API_URL, {
  headers: async () => ({ cookie: (await cookies()).toString() }),
  parseDate: false,
});

export async function loadTaxYear(jahr: SupportedTaxYear) {
  const { data, error } = await yearApi.api.v1.years({ jahr }).get();
  if (error?.status === 401) redirect("/login");
  if (error && error.status !== 404) throw new Error("Steuerjahr konnte nicht geladen werden.");
  return data;
}

export async function requestTaxYear(query?: string | string[]): Promise<SupportedTaxYear> {
  return selectedTaxYear(query, (await cookies()).get(TAX_YEAR_COOKIE)?.value);
}

export type ElsterError = { text: string; summary: string; eric: boolean };

export async function loadTaxValidation(jahr: SupportedTaxYear) {
  const { data, error } = await yearApi.api.v1.years({ jahr }).validation.get();
  if (error?.status === 401) redirect("/login");
  return data;
}

type Validation = Awaited<ReturnType<typeof loadTaxValidation>>;

export function currentEricErrors(validation: Validation) {
  const submission = validation?.submission;
  return submission?.stale === false ? submission.meldungen.filter(({ art }) => art === "fehler") : [];
}

export async function loadElsterErrors(
  jahr: SupportedTaxYear,
  fieldOf: (ref: TaxRef) => string | undefined,
): Promise<Record<string, ElsterError>> {
  return elsterErrorsFromValidation(await loadTaxValidation(jahr), fieldOf);
}

export function elsterErrorsFromValidation(
  data: Validation,
  fieldOf: (ref: TaxRef) => string | undefined,
): Record<string, ElsterError> {
  if (!data) return {};
  const errors: Record<string, ElsterError> = {};
  for (const [meldung, eric] of [
    ...data.serverMeldungen.fehler.map((serverMeldung) => [serverMeldung, false] as const),
    ...currentEricErrors(data).map((ericMeldung) => [ericMeldung, true] as const),
  ]) {
    const field = meldung.ref ? fieldOf(meldung.ref) : undefined;
    if (!field) continue;
    const summary = ("label" in meldung ? meldung.label : undefined) ?? meldung.text;
    const previous = errors[field];
    errors[field] = previous
      ? {
          text: `${previous.text} ${meldung.text}`,
          summary: previous.summary === summary ? summary : `${previous.summary} ${summary}`,
          eric: previous.eric || eric,
        }
      : { text: meldung.text, summary, eric };
  }
  return errors;
}
