"use client";

import { cn } from "cn";
import { ArrowUp, ArrowUpRight, BatteryFull, Plug, Signal, Wifi, Wrench } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FieldCode, HerkunftMark } from "@/components/data-marks";
import { STEUERJAHR } from "@/lib/mock/tax-year";

const STEP_MS = 4500;
const STEPS = [
  {
    label: "Arbeitsmittel",
    frage: "Monitor fürs Büro, nur beruflich. Am 3. März 2025 für 329 € inkl. 19 % USt gekauft.",
    tools: "get_entry_schema · add_entry",
    ergebnis: "Monitor",
    antwort: "Als Arbeitsmittel erfasst. Die Rechnung kannst du in der Web-App verknüpfen.",
    feld: "E0204402",
    wert: "329,00 €",
  },
  {
    label: "Homeoffice",
    frage: "Übernimm die Homeoffice-Tage aus meinem Arbeitskalender für 2025.",
    tools: "get_kalender · get_entry_schema · add_entry",
    ergebnis: "Homeoffice",
    antwort: "Der Eintrag übernimmt die Tage aus dem Kalender.",
    feld: "E0204507",
    wert: "148 Tage",
  },
  {
    label: "Arbeitsweg",
    frage: "Für meine Fahrten ins Büro waren es 18 km einfach, alles mit dem Auto.",
    tools: "get_kalender · get_entry_schema · add_entry",
    ergebnis: "Wege zur Arbeit",
    antwort: "Arbeitsweg erfasst. In der Web-App kannst du die ELSTER-Prüfung starten.",
    feld: "E0203504",
    wert: "18 km",
  },
] as const;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const ENTER =
  "transition duration-500 ease-out starting:translate-y-3 starting:opacity-0 motion-reduce:transition-none";

export function HowItWorks() {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
  const autoplay = playing && visible && !reducedMotion;
  const active = reducedMotion && playing ? STEPS.length - 1 : selected;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false), {
      threshold: 0.35,
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setInterval(() => setSelected((step) => (step + 1) % STEPS.length), STEP_MS);
    return () => window.clearInterval(timer);
  }, [autoplay]);

  const fertig = active === STEPS.length - 1;

  return (
    <section
      ref={sectionRef}
      id="ablauf"
      aria-labelledby="ablauf-titel"
      className="relative overflow-hidden bg-primary py-20 text-primary-foreground sm:py-28"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 -left-40 size-[32rem] rounded-full bg-accent/45 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 -bottom-48 size-[28rem] rounded-full bg-accent/30 blur-3xl"
      />

      <div className="relative mx-auto max-w-[80rem] px-5 sm:px-8">
        <div className="mx-auto max-w-[46rem] text-center">
          <h2
            id="ablauf-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em] text-balance"
          >
            Angaben im Chat erfassen und in der Web-App prüfen
          </h2>
        </div>

        <ol aria-label="Schritte im Beispiel" className="mx-auto mt-10 flex w-fit gap-1 rounded-full bg-white/10 p-1.5">
          {STEPS.map((step, index) => (
            <li key={step.label}>
              <button
                type="button"
                aria-pressed={active === index}
                onClick={() => {
                  setSelected(index);
                  setPlaying(false);
                }}
                className={cn(
                  "relative overflow-hidden rounded-full px-3.5 py-2 text-sm font-semibold transition-colors sm:px-5",
                  active === index
                    ? "bg-primary-foreground text-primary"
                    : "text-primary-muted-foreground hover:bg-white/10 hover:text-primary-foreground",
                )}
              >
                <span className="font-mono tabular-nums">{index + 1}.</span> {step.label}
                {active === index && autoplay && (
                  <span
                    key={active}
                    aria-hidden="true"
                    style={{ transitionDuration: `${STEP_MS}ms` }}
                    className="absolute inset-x-3 bottom-1 h-0.5 origin-left rounded-full bg-accent/50 transition-transform ease-linear starting:scale-x-0"
                  />
                )}
              </button>
            </li>
          ))}
        </ol>

        <figure className="mt-12">
          <div className="grid items-center gap-10 lg:grid-cols-[20rem_1fr] lg:gap-16 xl:px-12">
            <div className="mx-auto w-full max-w-[20rem] rounded-[3rem] bg-[#111] p-2.5 shadow-[0_40px_80px_-24px_rgb(0_0_0/0.7)] ring-1 ring-white/15">
              <div className="relative flex h-[36rem] flex-col overflow-hidden rounded-[2.5rem] bg-background text-foreground">
                <div
                  aria-hidden="true"
                  className="absolute top-2.5 left-1/2 z-10 h-7 w-24 -translate-x-1/2 rounded-full bg-[#111]"
                />
                <div aria-hidden="true" className="flex items-center justify-between px-7 pt-3.5 text-xs font-semibold">
                  <span className="tabular-nums">9:41</span>
                  <span className="flex items-center gap-1">
                    <Signal className="size-3.5" />
                    <Wifi className="size-3.5" />
                    <BatteryFull className="size-4" />
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2.5 border-b px-4 pb-3">
                  <span
                    aria-hidden="true"
                    className="flex size-8 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground"
                  >
                    C
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm leading-tight font-semibold">Claude</span>
                    <span className="flex items-center gap-1 font-mono text-[11px] text-success">
                      <Plug aria-hidden="true" className="size-3" />
                      Tax-Tracker /mcp
                    </span>
                  </span>
                </div>

                <div className="relative flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden px-3.5 pb-3 text-[13px] leading-snug">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-background to-transparent"
                  />
                  {STEPS.slice(0, active + 1).map((step) => (
                    <div key={step.label} className="flex flex-col gap-2">
                      <div
                        className={cn(
                          "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-accent-subtle px-3 py-2",
                          ENTER,
                        )}
                      >
                        <span className="font-medium text-accent-subtle-foreground">{step.frage}</span>
                      </div>
                      <div
                        className={cn(
                          "mr-6 rounded-xl bg-primary px-3 py-2 font-mono text-[11px] text-primary-foreground delay-300",
                          ENTER,
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-primary-muted-foreground">
                          <Wrench aria-hidden="true" className="size-3" />
                          {step.tools}
                        </span>
                        <span className="mt-1 block tabular-nums">{step.wert}</span>
                      </div>
                      <p className={cn("mr-6 delay-700", ENTER)}>{step.antwort}</p>
                    </div>
                  ))}
                </div>

                <div aria-hidden="true" className="px-3.5 pb-2">
                  <div className="flex items-center justify-between rounded-full border bg-card py-1.5 pr-1.5 pl-4 text-[13px] text-muted-foreground">
                    Antworten …
                    <span className="flex size-7 items-center justify-center rounded-full bg-accent text-accent-foreground">
                      <ArrowUp className="size-4" />
                    </span>
                  </div>
                  <div className="mx-auto mt-2.5 h-1 w-28 rounded-full bg-foreground/80" />
                </div>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-3xl bg-card text-foreground shadow-[0_40px_80px_-24px_rgb(0_0_0/0.6)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
                <div>
                  <p className="font-semibold">Erklärung {STEUERJAHR} · Anlage N</p>
                  <p className="text-sm text-muted-foreground">Werbungskosten</p>
                </div>
                <p
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs font-semibold transition-colors",
                    fertig ? "bg-success-subtle text-success" : "bg-muted text-muted-foreground",
                  )}
                >
                  {fertig ? "Einträge erfasst" : "Wird befüllt"}
                </p>
              </div>

              <ul>
                {STEPS.map((step, index) => {
                  const leer = index > active;
                  const neu = index === active;
                  return (
                    <li
                      key={step.label}
                      className={cn(
                        "flex items-center justify-between gap-4 border-b px-5 py-3.5 transition-colors duration-500 sm:px-6",
                        neu && "bg-accent-subtle shadow-[inset_3px_0_0_var(--color-accent)]",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <FieldCode code={step.feld} />
                          <span className="font-medium">{step.label}</span>
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                          <HerkunftMark herkunft="nutzer" />
                          <span className="truncate">{step.ergebnis}</span>
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {leer ? (
                          <span className="inline-block rounded-md border border-dashed px-2.5 py-0.5 text-sm text-muted-foreground">
                            leer
                          </span>
                        ) : (
                          <span className="font-mono tabular-nums">{step.wert}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-5 sm:px-6">
                <Link href="/app/belege" className="text-sm font-semibold text-accent">
                  Beleg verknüpfen
                </Link>
                <Link
                  href="/app/erklaerung"
                  className="group inline-flex items-center gap-1 text-sm font-semibold text-accent"
                >
                  In der Web-App prüfen
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  />
                </Link>
              </div>
            </div>
          </div>
          <figcaption className="mt-8 text-center text-sm text-primary-muted-foreground">
            Beispielgespräch mit erfundenen Werten.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
