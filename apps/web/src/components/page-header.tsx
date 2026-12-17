import Link from "next/link";
import type { ReactNode } from "react";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";

export function PageHeader({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 max-md:rounded-b-[20px] max-md:border-b max-md:border-border/70 max-md:bg-card/85 max-md:shadow-[0_10px_30px_-18px_rgb(34_11_30/0.35)] max-md:backdrop-blur-md md:pointer-events-none">
      <div className="relative mx-auto flex h-16 w-full max-w-[80rem] items-center justify-between gap-3 px-5 sm:px-8 md:h-[5.25rem] md:*:pointer-events-auto">
        <Link
          href="/"
          aria-label="Tax-Tracker, zur Homepage"
          className="flex h-11 shrink-0 items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:glass md:pr-4 md:pl-3.5 md:max-lg:px-2.5"
        >
          {/* WHY: the wordmark would collide with the centered nav pill between md and lg. */}
          <TaxTrackerLogo
            size="sm"
            className="whitespace-nowrap max-[24rem]:[&>span]:hidden md:max-lg:[&>span]:hidden"
          />
        </Link>
        {children}
      </div>
    </header>
  );
}
