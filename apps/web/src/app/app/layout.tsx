import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AccountMenu } from "@/components/app/account-menu";
import { AppNav } from "@/components/app/app-nav";
import { ServerStatus, ServerStatusFallback } from "@/components/app/server-status";
import { requestTaxYear } from "@/components/app/tax-year-data";
import { LegalLinks } from "@/components/legal-links";
import { PageHeader } from "@/components/page-header";
import { getMe } from "@/lib/api";

export const metadata: Metadata = {
  robots: { index: false },
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [me, taxYear] = await Promise.all([getMe(), requestTaxYear()]);

  return (
    <div className="flex min-h-svh flex-col">
      <PageHeader>
        <AccountMenu name={me.name} email={me.email} />
      </PageHeader>

      <AppNav cookieYear={taxYear} />

      <main className="mx-auto w-full max-w-[80rem] flex-1 px-5 pt-4 pb-12 sm:px-8 md:pt-8">{children}</main>

      <footer className="mx-auto w-full max-w-[80rem] px-5 pb-32 sm:px-8 md:pb-10">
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
