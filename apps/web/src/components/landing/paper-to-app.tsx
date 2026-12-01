import { ArrowDown, ArrowRight, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { Amount, FieldCode, HerkunftMark } from "@/components/data-marks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatAmount, formatEuro, plural } from "@/lib/format";
import {
  ANLAGEN,
  BELEGE,
  ERKLAERUNG,
  JAHRESWERTE,
  STEUERJAHR,
  SUMMEN,
  type Anlage,
  type Herkunft,
  type Kategorie,
} from "@/lib/mock/tax-year";

interface Posten {
  feld: string;
  titel: string;
  detail: string | null;
  herkunft: Herkunft | "berechnet";
  wert: string;
}

interface Werbungskosten {
  feld: string;
  herkunft: Herkunft;
  betrag: number;
  titel: string[];
}

const WERBUNGSKOSTEN = new Map<Kategorie, Werbungskosten>();
for (const beleg of BELEGE) {
  if (beleg.anlage !== "N" || !beleg.feld) continue;
  const eintrag = WERBUNGSKOSTEN.get(beleg.kategorie);
  if (eintrag) {
    eintrag.betrag += beleg.betrag;
    eintrag.titel.push(beleg.titel);
  } else {
    WERBUNGSKOSTEN.set(beleg.kategorie, {
      feld: beleg.feld,
      herkunft: beleg.herkunft,
      betrag: beleg.betrag,
      titel: [beleg.titel],
    });
  }
}

const PAPIERZEILEN: readonly { zeile: number; kategorie: Kategorie }[] = [
  { zeile: 41, kategorie: "Arbeitsmittel" },
  { zeile: 45, kategorie: "Homeoffice" },
  { zeile: 46, kategorie: "Wege zur Arbeit" },
];

function betrag(kategorie: Kategorie): number {
  return WERBUNGSKOSTEN.get(kategorie)?.betrag ?? 0;
}

const WEITERE_ZEILEN = SUMMEN.N - PAPIERZEILEN.reduce((total, zeile) => total + betrag(zeile.kategorie), 0);

const REITER: readonly { anlage: Anlage; grenze: number; grenzTitel: string; posten: readonly Posten[] }[] = [
  {
    anlage: "N",
    grenze: JAHRESWERTE.arbeitnehmerPauschbetrag,
    grenzTitel: "Pauschbetrag",
    posten: PAPIERZEILEN.flatMap(({ kategorie }) => {
      const eintrag = WERBUNGSKOSTEN.get(kategorie);
      if (!eintrag) return [];
      return [
        {
          feld: eintrag.feld,
          titel: kategorie,
          detail:
            eintrag.titel.length > 1 ? plural(eintrag.titel.length, "Beleg", "Belege") : (eintrag.titel[0] ?? null),
          herkunft: eintrag.herkunft,
          wert: formatAmount(eintrag.betrag),
        },
      ];
    }),
  },
  {
    anlage: "KAP",
    grenze: JAHRESWERTE.sparerPauschbetrag,
    grenzTitel: "Sparer-Pauschbetrag",
    posten: ERKLAERUNG.KAP.map((zeile) => ({ ...zeile, detail: null })),
  },
  {
    anlage: "SO",
    grenze: JAHRESWERTE.freigrenzeVeraeusserung,
    grenzTitel: "Freigrenze",
    posten: ERKLAERUNG.SO.map((zeile) => ({ ...zeile, detail: null })),
  },
];

function Abstand({ summe, grenze, titel }: { summe: number; grenze: number; titel: string }) {
  const differenz = summe - grenze;
  return (
    <span className="rounded-full bg-accent-subtle px-2.5 py-1 text-xs font-semibold text-accent-subtle-foreground">
      {formatEuro(Math.abs(differenz))} {differenz > 0 ? "über" : "unter"} {titel}
    </span>
  );
}

export function PaperToApp() {
  return (
    <section id="ablauf" aria-labelledby="ablauf-titel" className="border-y bg-card py-20 lg:py-24">
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <div className="mx-auto max-w-[48rem] text-center">
          <p className="text-sm font-semibold text-accent">Vom Vordruck zur Web-App</p>
          <h2
            id="ablauf-titel"
            className="mt-3 text-[clamp(2rem,2.6vw+1rem,2.75rem)] leading-[1.1] font-extrabold tracking-[-0.03em]"
          >
            Aus Papier wird Klarheit<span className="text-accent">.</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
            Nach Anlagen sortiert, mit ELSTER-Feld und Herkunft zu jedem Betrag.
          </p>
        </div>

        <div className="mt-14 grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.25fr)]">
          <div className="rounded-xl border bg-background/90 p-5 opacity-90 lg:scale-[0.98]">
            <div className="flex items-center justify-between gap-3 border-b pb-3">
              <span className="font-mono text-xs font-bold text-muted-foreground">Anlage N {STEUERJAHR}</span>
              <span className="rounded-sm border bg-card px-2 py-0.5 font-mono text-[0.625rem] text-muted-foreground">
                Papier
              </span>
            </div>
            <dl className="mt-4 flex flex-col gap-3 font-mono text-xs">
              {PAPIERZEILEN.map((zeile) => (
                <div key={zeile.zeile} className="rounded-sm border bg-card p-2.5">
                  <div className="flex justify-between text-[0.625rem] text-muted-foreground">
                    <span>Zeile {zeile.zeile}</span>
                    <span>{WERBUNGSKOSTEN.get(zeile.kategorie)?.feld}</span>
                  </div>
                  <div className="mt-1 flex justify-between gap-3 font-bold">
                    <dt>{zeile.kategorie}</dt>
                    <dd className="tabular-nums">{formatEuro(betrag(zeile.kategorie))}</dd>
                  </div>
                </div>
              ))}
              <div className="flex justify-between gap-3 px-2.5 text-muted-foreground">
                <dt>Weitere Zeilen</dt>
                <dd className="tabular-nums">{formatEuro(WEITERE_ZEILEN)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-sm bg-primary p-3 text-primary-foreground">
                <dt className="text-[0.6875rem]">Summe Werbungskosten</dt>
                <dd className="text-sm font-bold tabular-nums">{formatEuro(SUMMEN.N)}</dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col items-center gap-2 text-center" aria-hidden="true">
            <span className="hidden h-16 w-0.5 bg-linear-to-b from-transparent to-accent lg:block" />
            <span className="flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-md">
              <ArrowDown className="size-5 lg:hidden" strokeWidth={2.5} />
              <ArrowRight className="hidden size-5 lg:block" strokeWidth={2.5} />
            </span>
            <span className="rounded-full border border-accent/20 bg-accent-subtle px-3 py-1 font-mono text-[0.6875rem] font-bold whitespace-nowrap text-accent">
              ERiC 44.3.6.0
            </span>
            <span className="hidden h-16 w-0.5 bg-linear-to-b from-accent to-transparent lg:block" />
          </div>

          <div className="overflow-hidden rounded-2xl border bg-card shadow-[0_24px_60px_-30px_rgb(34_11_30/0.35)]">
            <div className="flex items-center justify-between gap-3 border-b bg-background px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full bg-border" />
                <span className="size-2.5 rounded-full bg-border" />
                <span className="size-2.5 rounded-full bg-border" />
                <span className="ml-2 text-sm font-semibold">Erklärung {STEUERJAHR}</span>
              </div>
              <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground">
                Beispieldaten
              </span>
            </div>

            <Tabs defaultValue="N" className="gap-0">
              <TabsList variant="line" className="h-auto! w-full justify-start gap-1 rounded-none border-b px-3 pt-2">
                {REITER.map((reiter) => (
                  <TabsTrigger
                    key={reiter.anlage}
                    value={reiter.anlage}
                    className="flex-none px-2.5 pb-2.5 text-sm font-semibold after:bg-accent group-data-horizontal/tabs:after:bottom-[-1px] data-active:text-accent"
                  >
                    {ANLAGEN[reiter.anlage].titel}
                  </TabsTrigger>
                ))}
              </TabsList>

              {REITER.map((reiter) => (
                <TabsContent key={reiter.anlage} value={reiter.anlage} className="flex flex-col gap-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-4">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        {ANLAGEN[reiter.anlage].summenTitel} {STEUERJAHR}
                      </p>
                      <Amount value={SUMMEN[reiter.anlage]} className="mt-0.5 block text-2xl font-extrabold" />
                    </div>
                    <Abstand summe={SUMMEN[reiter.anlage]} grenze={reiter.grenze} titel={reiter.grenzTitel} />
                  </div>
                  <ul className="flex flex-col gap-2">
                    {reiter.posten.map((posten) => (
                      <li
                        key={posten.feld}
                        className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{posten.titel}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <FieldCode code={posten.feld} />
                            <HerkunftMark herkunft={posten.herkunft} className="text-xs" />
                            {posten.detail ? (
                              <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                                {posten.detail}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <span className="font-mono text-sm font-bold whitespace-nowrap tabular-nums">
                          {posten.wert} €
                        </span>
                      </li>
                    ))}
                  </ul>
                </TabsContent>
              ))}
            </Tabs>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-background px-4 py-3 text-sm sm:px-5">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <LockKeyhole aria-hidden="true" className="size-4 shrink-0 text-accent" />
                ELSTER-Abgabe: erst nach deiner Freigabe
              </span>
              <Link
                href="/app/erklaerung"
                className="inline-flex items-center gap-1 rounded-sm font-semibold text-accent hover:underline"
              >
                In der Web-App ansehen
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
