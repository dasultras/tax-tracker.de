"use client";

import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select as SelectPrimitive } from "radix-ui";
import { useEffect, useState, useTransition } from "react";
import { parseTaxYear, TAX_YEAR_COOKIE } from "@/components/app/tax-year";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";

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
      <SelectPrimitive.Trigger
        aria-label="Steuerjahr"
        aria-busy={pending}
        className="flex w-full flex-col items-center gap-1 rounded-full bg-background/70 px-1 py-2 text-[10px] leading-[1.3] font-semibold text-muted-foreground ring-1 ring-border transition-[opacity,background-color] outline-none ring-inset hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-busy:opacity-60 data-[state=open]:bg-muted sm:text-[11px]"
      >
        <span className="flex h-5 items-center gap-0.5 font-mono text-sm text-foreground tabular-nums">
          <SelectValue />
          <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
        </span>
        Steuerjahr
      </SelectPrimitive.Trigger>
      <SelectContent position="popper" align="end" sideOffset={10} className="min-w-32 bg-card/85 backdrop-blur-md">
        {YEARS.map((option) => (
          <SelectItem key={option} value={String(option)} className="py-2 font-mono font-semibold tabular-nums">
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
