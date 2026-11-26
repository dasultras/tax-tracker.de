import Link from "next/link";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "#so-funktioniert-es", label: "So funktioniert es" },
  { href: "#daten", label: "Deine Daten" },
  { href: "#installation", label: "Installation" },
  { href: "#faq", label: "Fragen" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-3 z-40 px-3 sm:top-4 sm:px-6">
      <div className="mx-auto flex max-w-[76rem] items-center justify-between gap-4 rounded-full bg-card/80 py-2 pr-2 pl-4 shadow-[0_10px_30px_-14px_rgb(34_11_30/0.35)] backdrop-blur-md sm:pl-5">
        <Link href="/" className="rounded-full" aria-label="Tax-Tracker, Startseite">
          <TaxTrackerLogo size="sm" />
        </Link>
        <nav aria-label="Abschnitte" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Button asChild size="lg" className="rounded-full px-4">
          <Link href="/app">Demo öffnen</Link>
        </Button>
      </div>
    </header>
  );
}
