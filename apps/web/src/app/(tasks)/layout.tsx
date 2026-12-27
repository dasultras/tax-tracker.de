import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LegalLinks } from "@/components/legal-links";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";

export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };

export default function TaskLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-svh max-w-3xl flex-col gap-8 px-4 py-6 sm:gap-12 sm:px-8 sm:py-10">
      <header>
        <TaxTrackerLogo size="sm" />
      </header>
      <main className="flex flex-1 flex-col gap-6 [&_[data-slot=button]]:min-h-11">{children}</main>
      <footer className="border-t pt-2 [&_a]:py-3">
        <LegalLinks />
      </footer>
    </div>
  );
}
