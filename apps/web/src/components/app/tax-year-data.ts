import type { TaxRef } from "@tax-tracker/shared/steuer/berechne";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { selectedTaxYear, TAX_YEAR_COOKIE } from "@/components/app/tax-year";
import { api } from "@/lib/api";

export async function loadTaxYear(jahr: SupportedTaxYear) {
  const { data, error } = await api.api.v1.years({ jahr }).get();
  if (error?.status === 401) redirect("/login");
  if (error && error.status !== 404) throw new Error("Steuerjahr konnte nicht geladen werden.");
  return data;
}

export type EntryRow = NonNullable<Awaited<ReturnType<typeof loadTaxYear>>>["entries"][number];

export async function requestTaxYear(query?: string | string[]): Promise<SupportedTaxYear> {
  return selectedTaxYear(query, (await cookies()).get(TAX_YEAR_COOKIE)?.value);
}

export type ElsterError = { text: string; summary: string; eric: boolean };

export async function loadFieldValidation(jahr: SupportedTaxYear, fieldOf: (ref: TaxRef) => string | undefined) {
  const { data } = await api.api.v1.years({ jahr }).validation.get();
  const errors: Record<string, ElsterError> = {};
  if (!data) return { errors, jahrescheck: null };
  const ericErrors =
    data.submission?.stale === false ? data.submission.meldungen.filter(({ art }) => art === "fehler") : [];
  for (const [meldung, eric] of [
    ...data.serverMeldungen.fehler.map((serverMeldung) => [serverMeldung, false] as const),
    ...ericErrors.map((ericMeldung) => [ericMeldung, true] as const),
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
  return { errors, jahrescheck: { ...data.jahrescheck, kirchensteuer: data.kirchensteuer } };
}
