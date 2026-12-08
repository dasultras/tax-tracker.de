"use client";

import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { parseTaxYear, TAX_YEAR_COOKIE } from "@/components/app/tax-year";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const YEARS = Array.from(supportedTaxYearSchema.values).toReversed();

function rememberTaxYear(year: SupportedTaxYear) {
  document.cookie = `${TAX_YEAR_COOKIE}=${year}; Path=/app; Max-Age=31536000; SameSite=Lax`;
}

export function TaxYearSelect({ cookieYear }: { cookieYear: SupportedTaxYear }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const linkedYear = parseTaxYear(searchParams.getAll("jahr"));
  const [year, setYear] = useState(linkedYear ?? cookieYear);
  const [syncedLink, setSyncedLink] = useState(linkedYear);
  if (linkedYear !== syncedLink) {
    setSyncedLink(linkedYear);
    if (linkedYear) setYear(linkedYear);
  }

  useEffect(() => {
    if (linkedYear) rememberTaxYear(linkedYear);
  }, [linkedYear]);

  function select(value: string) {
    const next = parseTaxYear(value);
    if (!next) return;
    rememberTaxYear(next);
    setYear(next);
    startTransition(() => {
      if (!searchParams.has("jahr")) {
        router.refresh();
        return;
      }
      const params = new URLSearchParams(searchParams);
      params.set("jahr", String(next));
      router.replace(`${pathname}?${params}`, { scroll: false });
    });
  }

  return (
    <Select value={String(year)} onValueChange={select}>
      <SelectTrigger
        aria-label="Steuerjahr"
        aria-busy={pending}
        className="h-9 shrink-0 gap-2 rounded-full border-border bg-card pr-2.5 pl-3.5 font-semibold transition-opacity hover:bg-muted aria-busy:opacity-60 data-[size=default]:h-9"
      >
        <span className="text-muted-foreground max-xl:sr-only">Steuerjahr</span>
        <span className="font-mono tabular-nums">
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent position="popper" align="start" className="min-w-(--radix-select-trigger-width)">
        {YEARS.map((option) => (
          <SelectItem key={option} value={String(option)} className="py-2 font-mono font-semibold tabular-nums">
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
