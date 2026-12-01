import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { LegalLinks } from "@/components/legal-links";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";

export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col px-5 sm:px-8">
      <header className="mx-auto flex h-[5.25rem] w-full max-w-[76rem] items-center">
        <Link href="/" aria-label="Tax-Tracker, zur Homepage" className="rounded-full">
          <TaxTrackerLogo size="sm" />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center pb-[12svh]">
        <div className="w-full max-w-[26rem]">
          <h1 className="text-[1.875rem] leading-[1.2] font-bold tracking-[-0.03em]">{title}</h1>
          {children}
        </div>
      </main>

      <footer className="mx-auto flex w-full max-w-[76rem] flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Zur Startseite
        </Link>
        <LegalLinks />
      </footer>
    </div>
  );
}
