import { cn } from "cn";
import { Check, CornerDownRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { YearBand } from "@/components/year-band";
import { formatAmount } from "@/lib/format";
import { ANLAGEN, BELEGE, HOMEOFFICE, STEUERJAHR, SUMMEN, type Anlage } from "@/lib/mock/tax-year";

/** Die Homepage zeigt das fertige Jahr: nur Belege, die einer Anlage zugeordnet sind. */
const ZUGEORDNET = BELEGE.filter((beleg) => beleg.anlage !== null);

interface Quote {
  belegId: string;
  datum: string;
  text: string;
  ergebnis: string;
  betrag: number;
  /** Position im Zwölferraster ab `lg` und Seite, an der die Linie zum Monat sitzt */
  position: string;
  linie: string;
  step: number;
}

const QUOTES: readonly Quote[] = [
  {
    belegId: "b-02",
    datum: "22. Januar",
    text: "Fachbuch für die Arbeit gekauft, die Rechnung hängt an.",
    ergebnis: "Arbeitsmittel, Anlage N",
    betrag: 54.9,
    position: "lg:col-span-4 lg:col-start-1",
    linie: "lg:left-[12.5%]",
    step: 1,
  },
  {
    belegId: "b-10",
    datum: "19. August",
    text: "Hier ist der CSV-Export meiner Krypto-Verkäufe.",
    ergebnis: "Krypto, Anlage SO",
    betrag: 96.1,
    position: "lg:col-span-4 lg:col-start-5",
    linie: "lg:left-[87.5%]",
    step: 9,
  },
  {
    belegId: "b-15",
    datum: "19. Dezember",
    text: "Dieses Jahr waren es 148 Tage im Homeoffice.",
    ergebnis: `${HOMEOFFICE.tage} × ${HOMEOFFICE.satz},00 €, Anlage N`,
    betrag: HOMEOFFICE.betrag,
    position: "lg:col-span-4 lg:col-start-9",
    linie: "lg:left-[87.5%]",
    step: 12,
  },
];

const HIGHLIGHT = QUOTES.map((quote) => quote.belegId);
const ANLAGE_KEYS: readonly Anlage[] = ["N", "KAP", "SO"];

export function Hero() {
  return (
    <section aria-labelledby="hero-titel">
      <div className="mx-auto grid max-w-[76rem] gap-x-10 gap-y-8 px-5 pt-12 pb-12 sm:px-8 sm:pt-16 lg:grid-cols-12 lg:items-end lg:pb-14">
        <h1
          id="hero-titel"
          className="text-[clamp(2.375rem,3.4vw+1rem,3.875rem)] leading-[1.06] font-extrabold tracking-[-0.03em] lg:col-span-8"
        >
          Du erzählst es Claude. <span className="whitespace-nowrap">Tax-Tracker</span> macht daraus deine
          Steuererklärung.
        </h1>
        <div className="lg:col-span-4 lg:pb-1.5">
          <p className="max-w-[34rem] text-lg leading-relaxed text-muted-foreground">
            Belege, Fahrten, Homeoffice-Tage: Du schreibst sie in den Chat, wenn sie anfallen. Der Server ordnet sie der
            richtigen Anlage zu, rechnet nach und übermittelt am Ende direkt an ELSTER.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild variant="accent" size="xl">
              <a href="#installation">Selbst hosten</a>
            </Button>
            <Button asChild variant="outline" size="xl">
              <Link href="/app">Demo ansehen</Link>
            </Button>
          </div>
        </div>
      </div>

      <div className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-[76rem] px-5 py-12 sm:px-8 lg:py-14">
          <div className="flex flex-col gap-10 lg:flex-row lg:gap-8">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-primary-muted-foreground">
                Ein Beispieljahr: {STEUERJAHR}, erfasst im Chat
              </h2>
              <ol className="mt-5 grid gap-3 lg:grid-cols-12 lg:gap-x-1 lg:pb-6">
                {QUOTES.map((quote) => (
                  <li
                    key={quote.belegId}
                    style={{ "--band-i": quote.step } as CSSProperties}
                    className={cn("relative band-land", quote.position)}
                  >
                    <figure className="h-full rounded-2xl rounded-bl-sm bg-card p-4 text-card-foreground">
                      <blockquote className="text-base leading-snug font-medium">„{quote.text}“</blockquote>
                      <figcaption className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0 self-center text-accent" />
                          {quote.ergebnis}
                        </span>
                        <span className="ml-auto font-mono font-medium text-foreground tabular-nums">
                          {formatAmount(quote.betrag)} €
                        </span>
                      </figcaption>
                      <p className="sr-only">Erfasst am {quote.datum}</p>
                    </figure>
                    <span
                      aria-hidden="true"
                      className={cn("absolute top-full hidden h-6 w-0.5 bg-accent-subtle lg:block", quote.linie)}
                    />
                  </li>
                ))}
              </ol>
              <YearBand belege={ZUGEORDNET} tone="plum" highlight={HIGHLIGHT} animate className="mt-8 lg:mt-0" />
            </div>

            <div
              style={{ "--band-i": 17 } as CSSProperties}
              className="flex band-land flex-col rounded-2xl bg-primary-raised p-5 lg:w-60 lg:shrink-0"
            >
              <h2 className="text-sm font-semibold">Abgabe {STEUERJAHR}</h2>
              <dl className="mt-4 flex flex-col gap-2.5 text-sm">
                {ANLAGE_KEYS.map((anlage) => (
                  <div key={anlage} className="flex items-baseline justify-between gap-3">
                    <dt className="text-primary-muted-foreground">{ANLAGEN[anlage].titel}</dt>
                    <dd className="font-mono font-medium tabular-nums">{formatAmount(SUMMEN[anlage])}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 flex items-start gap-3 border-t border-primary-border pt-5 lg:mt-auto">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent">
                  <Check aria-hidden="true" className="size-4" strokeWidth={3} />
                </span>
                <p className="text-sm leading-snug font-semibold">
                  An ELSTER übermittelt
                  <span className="mt-1 block font-mono text-xs font-medium text-primary-muted-foreground">
                    12.03.2026, 19:42
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
