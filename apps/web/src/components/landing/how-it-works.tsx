"use client";

import { cn } from "cn";
import { ArrowUp, ArrowUpRight, BatteryFull, FileText, Plug, Signal, Wifi, Wrench } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Amount, FieldCode, HerkunftMark } from "@/components/data-marks";
import { formatEuro } from "@/lib/format";
import {
  BELEGE,
  HOMEOFFICE,
  type Herkunft,
  type Kategorie,
  STEUERJAHR,
  SUMMEN,
  WEGE,
  ZUORDNUNG,
} from "@/lib/mock/tax-year";

const STEP_MS = 4500;

const MONITOR_DATEI = "monitor_rechnung.pdf";
const MONITOR = BELEGE.find((beleg) => beleg.datei === MONITOR_DATEI);
if (!MONITOR) throw new Error(`Mock-Beleg ${MONITOR_DATEI} fehlt in tax-year.ts`);

function summe(kategorie: Kategorie): number {
  return BELEGE.filter((beleg) => beleg.kategorie === kategorie).reduce((total, beleg) => total + beleg.betrag, 0);
}

const WEGE_BETRAG = summe("Wege zur Arbeit");

interface Step {
  label: string;
  frage: string;
  anhang?: string;
  tools: string;
  ergebnis: string;
  antwort: ReactNode;
}

const STEPS: readonly Step[] = [
  {
    label: "Beleg",
    frage: `Monitor-Rechnung hängt an – ${formatEuro(MONITOR.betrag)}.`,
    anhang: MONITOR_DATEI,
    tools: "record_entry",
    ergebnis: `${ZUORDNUNG.Arbeitsmittel.feld} +${formatEuro(MONITOR.betrag)}`,
    antwort: "Erfasst als Arbeitsmittel in Anlage N, mit Rechnung als Beleg.",
  },
  {
    label: "Homeoffice",
    frage: `Und dieses Jahr waren es ${HOMEOFFICE.tage} Tage im Homeoffice.`,
    tools: "record_entry · list_deductions",
    ergebnis: `${ZUORDNUNG.Homeoffice.feld} ${HOMEOFFICE.tage} × ${formatEuro(HOMEOFFICE.satz)} = ${formatEuro(HOMEOFFICE.betrag)}`,
    antwort: (
      <>
        Gespeichert. Bis zum Höchstbetrag von <Amount value={HOMEOFFICE.hoechstbetrag} /> wären noch{" "}
        <span className="font-mono tabular-nums">{HOMEOFFICE.resttage}</span> Tage möglich.
      </>
    ),
  },
  {
    label: "Wege",
    frage: `${WEGE.tage} Tage im Büro, ${WEGE.km} km einfach.`,
    tools: "record_entry",
    ergebnis: `${ZUORDNUNG["Wege zur Arbeit"].feld} ${WEGE.tage} Tage · ${WEGE.km} km = ${formatEuro(WEGE_BETRAG)}`,
    antwort: (
      <>
        Anlage N steht jetzt bei <Amount value={SUMMEN.N} /> Werbungskosten. Bereit zur Prüfung in der Web-App.
      </>
    ),
  },
];

interface Zeile {
  kategorie: Kategorie;
  detail: string;
  herkunft: Herkunft;
  /** Schritt, in dem die Zeile befüllt wird; `null` heißt: schon vorher erfasst */
  schritt: number | null;
  plus?: number;
}

const ZEILEN: readonly Zeile[] = [
  { kategorie: "Arbeitsmittel", detail: `inkl. ${MONITOR_DATEI}`, herkunft: "beleg", schritt: 0, plus: MONITOR.betrag },
  {
    kategorie: "Homeoffice",
    detail: `${HOMEOFFICE.tage} Tage × ${formatEuro(HOMEOFFICE.satz)}`,
    herkunft: "nutzer",
    schritt: 1,
    plus: HOMEOFFICE.betrag,
  },
  {
    kategorie: "Wege zur Arbeit",
    detail: `${WEGE.tage} Tage · ${WEGE.km} km`,
    herkunft: "nutzer",
    schritt: 2,
    plus: WEGE_BETRAG,
  },
  { kategorie: "Berufsverbände", detail: "Jahresbeitrag", herkunft: "beleg", schritt: null },
  { kategorie: "Kontoführung", detail: "Pauschale", herkunft: "nutzer", schritt: null },
];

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

  const gefuellt = ZEILEN.filter((zeile) => zeile.schritt === null || zeile.schritt <= active);
  const laufendeSumme = gefuellt.reduce((total, zeile) => total + summe(zeile.kategorie), 0);
  const fertig = active === STEPS.length - 1;

  return (
    <section
      ref={sectionRef}
      id="so-funktioniert-es"
      aria-labelledby="so-funktioniert-es-titel"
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

      <div className="relative mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="mx-auto max-w-[46rem] text-center">
          <h2
            id="so-funktioniert-es-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em] text-balance"
          >
            Ein Satz im Chat. Sofort im richtigen Feld.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-primary-muted-foreground">
            Du schreibst Claude oder ChatGPT, was angefallen ist. Gerechnet, geprüft und gespeichert wird auf deinem
            Server, das Modell schätzt nichts.
            <sup>
              <a href="#fn-1" aria-label="Fußnote 1" className="ml-0.5 font-semibold text-primary-foreground underline">
                1
              </a>
            </sup>
          </p>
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
                        {step.anhang && (
                          <span className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-card px-2 py-1.5 font-mono text-[11px] font-medium">
                            <FileText aria-hidden="true" className="size-3.5 shrink-0 text-accent" />
                            {step.anhang}
                          </span>
                        )}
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
                        <span className="mt-1 block tabular-nums">{step.ergebnis}</span>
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
                  {fertig ? "Anlage N erfasst" : "Wird befüllt"}
                </p>
              </div>

              <ul>
                {ZEILEN.map((zeile) => {
                  const feld = ZUORDNUNG[zeile.kategorie].feld;
                  const leer = zeile.schritt !== null && zeile.schritt > active;
                  const neu = zeile.schritt === active;
                  return (
                    <li
                      key={zeile.kategorie}
                      className={cn(
                        "flex items-center justify-between gap-4 border-b px-5 py-3.5 transition-colors duration-500 sm:px-6",
                        neu && "bg-accent-subtle shadow-[inset_3px_0_0_var(--color-accent)]",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          {feld && <FieldCode code={feld} />}
                          <span className="font-medium">{zeile.kategorie}</span>
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                          <HerkunftMark herkunft={zeile.herkunft} />
                          <span className="truncate">{zeile.detail}</span>
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {leer ? (
                          <span className="inline-block rounded-md border border-dashed px-2.5 py-0.5 text-sm text-muted-foreground">
                            leer
                          </span>
                        ) : (
                          <Amount value={summe(zeile.kategorie)} className={cn(neu && "text-accent")} />
                        )}
                        {neu && zeile.plus !== undefined && (
                          <span className={cn("block font-mono text-xs font-semibold text-accent tabular-nums", ENTER)}>
                            +{formatEuro(zeile.plus)}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-5 sm:px-6">
                <div>
                  <p className="text-sm text-muted-foreground">Summe Werbungskosten</p>
                  <Amount value={laufendeSumme} className="text-2xl font-semibold tracking-tight" />
                </div>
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
            Beispielgespräch mit erfundenen Werten. Die MCP-Schnittstelle ist in Arbeit.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
