import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AppNav } from "@/components/app/app-nav";
import { ServerStatus, ServerStatusFallback } from "@/components/app/server-status";
import { SignOutButton } from "@/components/app/sign-out-button";
import { LegalLinks } from "@/components/legal-links";
import { TaxTrackerLogo, TaxTrackerMark } from "@/components/tax-tracker-logo";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  robots: { index: false },
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { data: me, error } = await api.api.v1.me.get();
  if (error?.status === 401) redirect("/login");
  if (!me) throw new Error("Session check failed", { cause: error });

  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex h-[5.25rem] w-full max-w-[76rem] items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" aria-label="Tax-Tracker, zur Homepage" className="shrink-0 rounded-full">
          <TaxTrackerMark size={24} aria-hidden="true" className="sm:hidden" />
          <TaxTrackerLogo size="sm" className="max-sm:hidden" />
        </Link>
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <p className="max-w-[9rem] truncate text-sm font-semibold sm:max-w-48" title={me.email}>
            {me.name}
          </p>
          <SignOutButton />
        </div>
      </header>

      <AppNav />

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
