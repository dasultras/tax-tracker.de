import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AccountMenu } from "@/components/app/account-menu";
import { AppNav } from "@/components/app/app-nav";
import { ServerStatus, ServerStatusFallback } from "@/components/app/server-status";
import { requestTaxYear } from "@/components/app/tax-year-data";
import { LegalLinks } from "@/components/legal-links";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import { getMe } from "@/lib/api";

export const metadata: Metadata = {
  robots: { index: false },
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [me, taxYear] = await Promise.all([getMe(), requestTaxYear()]);

  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-40 max-md:rounded-b-[20px] max-md:border-b max-md:border-border/70 max-md:bg-card/85 max-md:shadow-[0_10px_30px_-18px_rgb(34_11_30/0.35)] max-md:backdrop-blur-md md:pointer-events-none">
        <div className="mx-auto flex h-16 w-full max-w-[76rem] items-center justify-between gap-3 px-5 sm:px-8 md:h-[5.25rem] md:*:pointer-events-auto">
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
          <AccountMenu name={me.name} email={me.email} />
        </div>
      </header>

      <AppNav cookieYear={taxYear} />

      <main className="mx-auto w-full max-w-[76rem] flex-1 px-5 pt-4 pb-12 sm:px-8 md:pt-8">{children}</main>

      <footer className="mx-auto w-full max-w-[76rem] px-5 pb-32 sm:px-8 md:pb-10">
        <div className="flex flex-col gap-3 border-t pt-5 text-sm text-muted-foreground md:flex-row md:items-start md:justify-between md:gap-8">
          <Suspense fallback={<ServerStatusFallback />}>
            <ServerStatus />
          </Suspense>
          <div className="flex flex-col gap-2 md:items-end">
            <p className="max-w-[62ch] md:text-right">
              Tax-Tracker berechnet, sortiert und validiert deine Angaben. Das ist keine Steuerberatung im Sinne des
              StBerG.
            </p>
            <LegalLinks />
          </div>
        </div>
      </footer>
    </div>
  );
}
