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
    <header className="sticky top-0 z-40 rounded-b-[20px] border-b border-border/70 bg-card/85 shadow-[0_10px_30px_-18px_rgb(34_11_30/0.35)] backdrop-blur-md md:static md:rounded-none md:border-0 md:bg-transparent md:shadow-none md:backdrop-blur-none">
      <div className="mx-auto flex h-16 max-w-[80rem] items-center justify-between gap-4 px-5 md:h-[4.25rem] md:items-end md:px-8">
        <Link href="/" aria-label="Tax-Tracker, Startseite" className="flex h-11 items-center rounded-md">
          <TaxTrackerLogo size="sm" />
        </Link>
        <nav
          aria-label="Abschnitte"
          className="hidden md:block lg:fixed lg:top-6 lg:left-1/2 lg:z-50 lg:-translate-x-1/2"
        >
          <ul className="flex h-11 items-center gap-0.5 rounded-full bg-card/80 px-2 shadow-[0_8px_24px_-16px_rgb(34_11_30/0.35)] ring-1 ring-border/75 backdrop-blur-md">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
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
          className="h-9 rounded-full px-4 text-sm font-semibold shadow-sm md:h-11 md:px-5"
        >
          <Link href="/app">
            <span className="md:hidden">Vorschau</span>
            <span className="hidden md:inline">Web-App-Vorschau</span>
            <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </header>
  );
}
