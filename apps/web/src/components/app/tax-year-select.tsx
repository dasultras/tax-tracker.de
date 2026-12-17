"use client";

import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select as SelectPrimitive } from "radix-ui";
import { useEffect, useRef, useState, useTransition } from "react";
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
  const trigger = useRef<HTMLButtonElement>(null);
  const pointerOpened = useRef(false);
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
        ref={trigger}
        aria-label="Steuerjahr"
        aria-busy={pending}
        onPointerDown={() => (pointerOpened.current = true)}
        onKeyDown={() => (pointerOpened.current = false)}
        className="flex w-full flex-col items-center gap-1 rounded-full px-1 py-2 text-[10px] leading-[1.3] font-semibold text-muted-foreground transition-[opacity,background-color] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 aria-busy:opacity-60 data-[state=open]:bg-muted sm:text-[11px]"
      >
        <span className="flex h-5 items-center gap-0.5 font-mono text-sm leading-none text-foreground tabular-nums">
          <SelectValue />
          <ChevronDown aria-hidden="true" className="size-3 text-muted-foreground" />
        </span>
        <span className="md:hidden">Jahr</span>
        <span className="max-md:hidden">Steuerjahr</span>
      </SelectPrimitive.Trigger>
      <SelectContent
        position="popper"
        align="end"
        sideOffset={10}
        onKeyDown={() => (pointerOpened.current = false)}
        onCloseAutoFocus={(event) => {
          if (!pointerOpened.current) return;
          // WHY: Radix refocuses the trigger by script, which Chromium marks :focus-visible even after a mouse pick.
          event.preventDefault();
          trigger.current?.focus({ focusVisible: false });
        }}
        className="min-w-32 bg-card/80 shadow-[0_8px_24px_-16px_rgb(34_11_30/0.35)] ring-border/75 backdrop-blur-md"
      >
        {YEARS.map((option) => (
          <SelectItem key={option} value={String(option)} className="py-2 font-mono font-semibold tabular-nums">
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
