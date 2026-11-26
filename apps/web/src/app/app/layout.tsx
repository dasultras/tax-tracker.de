import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AppNav } from "@/components/app/app-nav";
import { ServerStatus, ServerStatusFallback } from "@/components/app/server-status";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import { STEUERJAHR } from "@/lib/mock/tax-year";

export const metadata: Metadata = {
  robots: { index: false },
};

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex h-[5.25rem] w-full max-w-[76rem] items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" aria-label="Tax-Tracker, zur Homepage" className="rounded-full">
          <TaxTrackerLogo size="sm" />
        </Link>
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className="hidden text-muted-foreground sm:inline">Steuerjahr</span>
          <span className="font-mono font-semibold tabular-nums">{STEUERJAHR}</span>
          <span className="ml-1 rounded-full bg-accent-subtle px-2.5 py-1 text-xs font-semibold text-accent-subtle-foreground">
            Beispieldaten
          </span>
        </p>
      </header>

      <AppNav />

      <main className="mx-auto w-full max-w-[76rem] flex-1 px-5 pt-4 pb-12 sm:px-8 md:pt-8">{children}</main>

      <footer className="mx-auto w-full max-w-[76rem] px-5 pb-32 sm:px-8 md:pb-10">
        <div className="flex flex-col gap-3 border-t pt-5 text-sm text-muted-foreground md:flex-row md:items-start md:justify-between md:gap-8">
          <Suspense fallback={<ServerStatusFallback />}>
            <ServerStatus />
          </Suspense>
          <p className="max-w-[62ch] md:text-right">
            Tax-Tracker berechnet, sortiert und validiert deine Angaben. Das ist keine Steuerberatung im Sinne des
            StBerG.
          </p>
        </div>
      </footer>
    </div>
  );
}
