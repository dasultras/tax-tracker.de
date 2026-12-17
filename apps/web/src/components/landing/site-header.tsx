import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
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
    <PageHeader>
      <nav aria-label="Abschnitte" className="hidden md:block lg:absolute lg:left-1/2 lg:-translate-x-1/2">
        <ul className="flex h-11 items-center gap-0.5 rounded-full glass px-1.5 lg:px-2">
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
        className="h-9 rounded-full px-4 text-sm font-semibold shadow-sm md:h-11 md:shadow-[0_8px_24px_-14px_rgb(107_20_60/0.45)] lg:px-5"
      >
        <Link href="/app">
          <span className="lg:hidden">Web-App</span>
          <span className="hidden lg:inline">Zur Web-App</span>
          <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
        </Link>
      </Button>
    </PageHeader>
  );
}
