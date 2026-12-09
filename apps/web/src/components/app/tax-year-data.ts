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

export async function loadElsterErrors(
  jahr: SupportedTaxYear,
  fieldOf: (ref: TaxRef) => string | undefined,
): Promise<Record<string, string>> {
  const { data } = await yearApi.api.v1.years({ jahr }).validation.get();
  if (!data) return {};
  const ericErrors =
    data.submission?.stale === false ? data.submission.meldungen.filter(({ art }) => art === "fehler") : [];
  const errors: Record<string, string> = {};
  for (const { text, ref } of [...data.serverMeldungen.fehler, ...ericErrors]) {
    const field = ref ? fieldOf(ref) : undefined;
    if (field) errors[field] = errors[field] ? `${errors[field]} ${text}` : text;
  }
  return errors;
}
