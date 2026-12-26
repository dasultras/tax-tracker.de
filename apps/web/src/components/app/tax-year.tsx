import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { LockKeyhole } from "lucide-react";

export const TAX_YEAR_COOKIE = "tax_year";

export function parseTaxYear(value: string | string[] | null | undefined): SupportedTaxYear | undefined {
  const parsed = supportedTaxYearSchema.safeParse(Number(value));
  return parsed.success ? parsed.data : undefined;
}

/** `?jahr=` als Deep-Link vor dem gemerkten Jahr aus dem Cookie, sonst 2025. */
export function selectedTaxYear(query: string | string[] | undefined, cookie: string | undefined): SupportedTaxYear {
  return parseTaxYear(query) ?? parseTaxYear(cookie) ?? 2025;
}

export function TransmittedNotice() {
  return (
    <p className="flex items-center gap-2 rounded-lg border bg-accent-subtle px-4 py-3 text-sm text-accent-subtle-foreground">
      <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
      Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt. Fehler entdeckt? Die Korrektur geht direkt an dein
      Finanzamt, zum Beispiel über Mein ELSTER.
    </p>
  );
}
