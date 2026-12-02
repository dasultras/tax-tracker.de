import type { ReactNode } from "react";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import "./legal.css";

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#legal-main"
        className="sr-only rounded-full bg-card px-4 py-2 text-sm font-semibold shadow-sm focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Zum Inhalt springen
      </a>
      <SiteHeader />
      <main id="legal-main" className="flex-1 px-5 py-12 sm:px-8 sm:py-16">
        <div className="legal-container">{children}</div>
      </main>
      <SiteFooter compact />
    </div>
  );
}
