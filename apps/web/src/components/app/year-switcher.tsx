import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { LockKeyhole } from "lucide-react";
import Link from "next/link";

export function selectedTaxYear(value: string | string[] | undefined): SupportedTaxYear {
  const parsed = supportedTaxYearSchema.safeParse(Number(value));
  return parsed.success ? parsed.data : 2025;
}

export function YearSwitcher({
  jahr,
  path,
  filter,
}: {
  jahr: SupportedTaxYear;
  path: "/app" | "/app/belege";
  filter?: string;
}) {
  return (
    <nav aria-label="Steuerjahr" className="inline-flex gap-1 rounded-full border bg-card p-1">
      {Array.from(supportedTaxYearSchema.values)
        .toReversed()
        .map((year) => (
          <Link
            key={year}
            href={{ pathname: path, query: { jahr: year, ...(filter ? { filter } : {}) } }}
            aria-current={year === jahr ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-2 font-mono text-sm font-semibold tabular-nums",
              year === jahr ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {year}
          </Link>
        ))}
    </nav>
  );
}

export function TransmittedNotice() {
  return (
    <p className="flex items-center gap-2 rounded-lg border bg-accent-subtle px-4 py-3 text-sm text-accent-subtle-foreground">
      <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
      Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt.
    </p>
  );
}
