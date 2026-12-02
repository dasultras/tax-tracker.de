import Link from "next/link";
import { LegalLinks } from "@/components/legal-links";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import { Button } from "@/components/ui/button";

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <footer className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-[76rem] flex-col gap-5 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between md:gap-10">
          <TaxTrackerLogo size="sm" variant="inverted" />
          <p className="max-w-[48ch] text-sm leading-relaxed text-primary-muted-foreground md:mr-auto">
            Keine Steuerberatung im Sinne des StBerG. Tax-Tracker berechnet, sortiert und validiert nach festen Regeln.
          </p>
          <LegalLinks variant="inverted" />
        </div>
      </footer>
    );
  }

  return (
    <footer className="bg-primary text-primary-foreground">
      <div className="mx-auto max-w-[76rem] px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <p className="max-w-[16ch] text-[clamp(1.875rem,2.4vw+1rem,3.25rem)] leading-[1.08] font-extrabold tracking-[-0.03em] text-balance">
            Der nächste Beleg kann schon der erste sein.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="accent" size="xl" className="rounded-full">
              <a href="/#installation">Selbst hosten</a>
            </Button>
            <Button
              asChild
              size="xl"
              className="rounded-full border-primary-border bg-transparent hover:bg-primary-raised focus-visible:border-accent-subtle"
            >
              <Link href="/app">Demo ansehen</Link>
            </Button>
          </div>
        </div>

        <div className="mt-16 grid gap-x-16 gap-y-10 border-t border-primary-border pt-10 lg:grid-cols-12">
          <div className="flex flex-col items-start gap-4 lg:col-span-4">
            <TaxTrackerLogo size="sm" variant="inverted" />
            <p className="max-w-[26rem] text-sm leading-relaxed text-primary-muted-foreground">
              Tax-Tracker ist im Aufbau. Diese Seite zeigt den geplanten Funktionsumfang, alle Zahlen in den Beispielen
              sind erfunden.
            </p>
            <LegalLinks variant="inverted" />
          </div>
          <ol className="flex flex-col gap-4 text-sm leading-relaxed text-primary-muted-foreground lg:col-span-8">
            <li id="fn-1" className="flex gap-3">
              <span aria-hidden="true" className="font-mono font-semibold text-primary-foreground">
                1
              </span>
              <p className="max-w-[70ch]">
                Tax-Tracker ist keine Steuerberatung im Sinne des Steuerberatungsgesetzes (StBerG). Der Server
                berechnet, sortiert und validiert deine Angaben nach festen Regeln. Er bewertet nicht, was du ansetzen
                solltest.
              </p>
            </li>
            <li id="fn-2" className="flex gap-3">
              <span aria-hidden="true" className="font-mono font-semibold text-primary-foreground">
                2
              </span>
              <p className="max-w-[70ch]">
                Was du im Chat schreibst und Dateien, die du dort anhängst, verarbeitet der Modellanbieter, den du
                gewählt hast. Steuernummer, Adresse, IBAN und Zertifikat gibst du deshalb nur in der Web-App ein.
              </p>
            </li>
          </ol>
        </div>
      </div>
    </footer>
  );
}
