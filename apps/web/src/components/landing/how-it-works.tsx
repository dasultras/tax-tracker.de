"use client";

import { cn } from "cn";
import { ArrowUpRight, Plug, Wrench } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FieldCode } from "@/components/data-marks";

const STEPS = [
  {
    titel: "Du erzählst es im Chat",
    text: "Du schreibst Claude oder ChatGPT, was angefallen ist, oder lädst ein Foto vom Beleg hoch. Fragen stellst du genauso.",
  },
  {
    titel: "Der Server rechnet",
    text: "Pauschalen, Höchstbeträge und die Zuordnung zur Anlage sind fester Code. Das Modell schätzt nichts, es ruft den Server auf.",
  },
  {
    titel: "Du prüfst und gibst ab",
    text: "In der Web-App siehst du jede Zahl mit Beleg und ELSTER-Feld. Die Übermittlung startest du selbst.",
  },
] as const;

const REQUEST = `{ "jahr": 2024, "kategorie": "homeoffice" }`;
const RESULT = `{
  "tage": 148,
  "satz": 6.00,
  "betrag": 888.00,
  "hoechstbetrag": 1260.00,
  "herkunft": "nutzer"
}`;

/** Markiert den Teil des Gesprächs, der zum gewählten Schritt gehört. */
function part(active: number, step: number): string {
  return cn(
    "rounded-2xl outline-2 outline-offset-4 transition-[outline-color] duration-200",
    active === step ? "outline-accent" : "outline-transparent",
  );
}

export function HowItWorks() {
  const [active, setActive] = useState(0);

  return (
    <section id="so-funktioniert-es" aria-labelledby="so-funktioniert-es-titel" className="py-20 sm:py-28">
      <div className="mx-auto grid max-w-[76rem] gap-x-16 gap-y-12 px-5 sm:px-8 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5">
          <h2
            id="so-funktioniert-es-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            So funktioniert es
          </h2>
          <p className="mt-4 max-w-[30rem] text-lg leading-relaxed text-muted-foreground">
            Das Modell ist die Oberfläche. Gerechnet, geprüft und gespeichert wird auf deinem Server.
            <sup>
              <a href="#fn-1" aria-label="Fußnote 1" className="ml-0.5 font-semibold text-accent no-underline">
                1
              </a>
            </sup>
          </p>
          <ol className="mt-10 flex flex-col gap-2">
            {STEPS.map((step, index) => (
              <li key={step.titel}>
                <button
                  type="button"
                  aria-pressed={active === index}
                  onClick={() => setActive(index)}
                  className={cn(
                    "flex w-full gap-4 rounded-xl p-4 text-left transition-colors",
                    active === index ? "bg-accent-subtle" : "hover:bg-muted",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-sm font-semibold transition-colors",
                      active === index ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span>
                    <span className="block text-lg leading-snug font-semibold">{step.titel}</span>
                    <span className="mt-1 block leading-relaxed text-muted-foreground">{step.text}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <figure className="min-w-0 lg:col-span-7">
          <div className="rounded-3xl border bg-card">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
              <p className="font-semibold">Claude</p>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-success-subtle px-2.5 py-1 text-xs font-semibold text-success">
                <Plug aria-hidden="true" className="size-3.5" />
                Tax-Tracker verbunden
              </p>
            </div>
            <div className="flex flex-col gap-6 p-5 sm:p-7">
              <div className={cn("ml-auto max-w-[85%]", part(active, 0))}>
                <p className="rounded-2xl rounded-br-sm bg-accent-subtle px-4 py-3 font-medium text-accent-subtle-foreground">
                  Wie hoch ist meine Homeoffice-Pauschale für 2024?
                </p>
              </div>

              <div className={cn("flex flex-col gap-5", part(active, 1))}>
                <div className="overflow-hidden rounded-2xl bg-primary font-mono text-sm leading-relaxed text-primary-foreground">
                  <p className="flex items-center gap-2 border-b border-primary-border px-4 py-2.5 text-xs text-primary-muted-foreground">
                    <Wrench aria-hidden="true" className="size-3.5" />
                    Tax-Tracker
                    <span className="font-semibold text-primary-foreground">list_deductions</span>
                  </p>
                  <pre className="px-4 py-3 break-words whitespace-pre-wrap">{REQUEST}</pre>
                  <pre className="overflow-x-auto border-t border-primary-border px-4 py-3">{RESULT}</pre>
                </div>
                <p className="max-w-[92%] leading-relaxed">
                  Für 2024 sind 148 Homeoffice-Tage erfasst. 148 × 6,00 € ergibt{" "}
                  <span className="font-mono font-medium whitespace-nowrap tabular-nums">888,00 €</span>. Bis zum
                  Höchstbetrag von{" "}
                  <span className="font-mono font-medium whitespace-nowrap tabular-nums">1.260,00 €</span> wären noch 62
                  Tage möglich.
                </p>
              </div>

              <div className={part(active, 2)}>
                <Link
                  href="/app/erklaerung"
                  className="group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3 transition-colors hover:bg-muted"
                >
                  <FieldCode code="E0204507" />
                  <span className="font-medium">Homeoffice, Kalendertage</span>
                  <span className="font-mono font-medium tabular-nums">148</span>
                  <span className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-accent">
                    In der Web-App prüfen
                    <ArrowUpRight
                      aria-hidden="true"
                      className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    />
                  </span>
                </Link>
              </div>
            </div>
          </div>
          <figcaption className="mt-3 text-sm text-muted-foreground">
            Beispielgespräch mit erfundenen Werten. Der Werkzeugname steht für die geplante MCP-Schnittstelle.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
