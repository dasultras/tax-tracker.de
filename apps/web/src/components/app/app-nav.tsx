"use client";

import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { CalendarDays, FileCheck2, LayoutDashboard, ReceiptText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TaxYearSelect } from "@/components/app/tax-year-select";

const TABS = [
  { href: "/app", label: "Übersicht", icon: LayoutDashboard },
  { href: "/app/kalender", label: "Kalender", icon: CalendarDays },
  { href: "/app/belege", label: "Belege", icon: ReceiptText },
  { href: "/app/erklaerung", label: "Erklärung", icon: FileCheck2 },
] as const;

/** Schwebende Pill-Navigation der jahresbezogenen Bereiche: am Handy unten in Daumennähe, ab `md` oben in der Kopfzeile. */
export function AppNav({ cookieYear }: { cookieYear: SupportedTaxYear }) {
  const pathname = usePathname();

  // WHY: md:top centers the 66px pill on the layout's 5.25rem header row.
  return (
    <nav
      aria-label="Bereiche"
      className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:top-[0.5625rem] md:bottom-auto"
    >
      <ul className="pointer-events-auto flex w-full max-w-md gap-0.5 rounded-full glass p-1.5 md:w-auto md:max-w-none">
        {TABS.map((tab) => {
          const active = tab.href === "/app" ? pathname === "/app" : pathname.startsWith(tab.href);
          return (
            <li key={tab.href} className="min-w-0 flex-1 md:w-[5.5rem] md:flex-none">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-full px-1 py-2 text-[10px] leading-[1.3] font-semibold transition-colors sm:text-[11px]",
                  active
                    ? "bg-accent-subtle text-accent"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <tab.icon aria-hidden="true" className="size-5" strokeWidth={active ? 2.25 : 1.75} />
                {tab.label}
              </Link>
            </li>
          );
        })}
        <li className="min-w-0 flex-1 md:w-[5.5rem] md:flex-none">
          <TaxYearSelect cookieYear={cookieYear} />
        </li>
      </ul>
    </nav>
  );
}
