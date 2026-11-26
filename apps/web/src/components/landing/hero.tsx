import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { HeroPaperSlot } from "@/components/landing/hero-paper-slot";
import { Button } from "@/components/ui/button";

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-sm bg-accent-subtle px-2 py-0.5 font-mono text-[0.625rem] font-bold text-accent">
      {children}
    </span>
  );
}

const STATUS_ITEM =
  "inline-flex items-center gap-1.5 sm:not-first:before:mr-2.5 sm:not-first:before:text-border sm:not-first:before:content-['·']";

export function Hero() {
  return (
    <section aria-labelledby="hero-titel" className="overflow-x-clip pt-8 pb-10 sm:pt-10 sm:pb-14">
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <div className="mx-auto max-w-[60rem] text-center">
          <h1 id="hero-titel" className="text-[clamp(3rem,13vw,6rem)] leading-[0.92] font-extrabold tracking-[-0.04em]">
            Tax-Tracker<span className="text-accent">.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-[41rem] text-base leading-[1.5] text-muted-foreground sm:mt-5 sm:text-lg">
            Deine Einkommensteuererklärung entsteht im Chat – auf deinem Server gerechnet, geplant bis zur direkten
            Abgabe an ELSTER.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 sm:mt-7 sm:gap-4">
            <Button asChild variant="accent" size="xl" className="rounded-full px-7 shadow-sm">
              <Link href="/app">
                Web-App-Vorschau
                <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="xl" className="rounded-full border-input bg-card px-7">
              <a href="#ablauf">Ablauf ansehen</a>
            </Button>
          </div>
        </div>

        <HeroPaperSlot className="mt-8 sm:mt-10" />

        <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 text-center text-xs text-muted-foreground">
          <li className={STATUS_ITEM}>
            <Tag>Grundlage</Tag>
            ERiC 44.3.6.0 prüft Testdatensätze feldgenau
          </li>
          <li className={STATUS_ITEM}>
            <Tag>Geplant</Tag>
            Chat-Erfassung, Anlagen N, KAP, SO &amp; ELSTER-Abgabe
          </li>
          <li className={STATUS_ITEM}>
            <a href="#fn-1" className="underline decoration-border hover:text-foreground">
              Keine Steuerberatung nach StBerG
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}
