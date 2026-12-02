import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "/#ablauf", label: "Ablauf" },
  { href: "/#features", label: "Features" },
  { href: "/#daten", label: "Sicherheit" },
  { href: "/#installation", label: "Self-Hosting" },
  { href: "/#faq", label: "Fragen" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 max-md:rounded-b-[20px] max-md:border-b max-md:border-border/70 max-md:bg-card/85 max-md:shadow-[0_10px_30px_-18px_rgb(34_11_30/0.35)] max-md:backdrop-blur-md md:pointer-events-none">
      <div className="relative mx-auto flex h-16 max-w-[80rem] items-center justify-between gap-4 px-5 md:h-[4.25rem] md:items-end md:px-8">
        <Link
          href="/"
          aria-label="Tax-Tracker, Startseite"
          className="flex h-11 shrink-0 items-center rounded-full md:pointer-events-auto md:bg-card/80 md:pr-4 md:pl-3.5 md:shadow-[0_8px_24px_-16px_rgb(34_11_30/0.35)] md:ring-1 md:ring-border/75 md:backdrop-blur-md"
        >
          <TaxTrackerLogo size="sm" className="whitespace-nowrap" />
        </Link>
        <nav
          aria-label="Abschnitte"
          className="hidden md:pointer-events-auto md:block lg:absolute lg:bottom-0 lg:left-1/2 lg:-translate-x-1/2"
        >
          <ul className="flex h-11 items-center gap-0.5 rounded-full bg-card/80 px-1.5 shadow-[0_8px_24px_-16px_rgb(34_11_30/0.35)] ring-1 ring-border/75 backdrop-blur-md lg:px-2">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-full px-2.5 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground lg:px-3.5"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Button
          asChild
          variant="accent"
          className="h-9 rounded-full px-4 text-sm font-semibold shadow-sm md:pointer-events-auto md:h-11 md:shadow-[0_8px_24px_-14px_rgb(107_20_60/0.45)] lg:px-5"
        >
          <Link href="/app">
            <span className="lg:hidden">Vorschau</span>
            <span className="hidden lg:inline">Web-App-Vorschau</span>
            <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </header>
  );
}
