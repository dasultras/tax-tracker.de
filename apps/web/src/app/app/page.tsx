import { cn } from "cn";
import { Check, ChevronRight, CircleAlert, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ScreenHeader, Surface, SurfaceTitle } from "@/components/app/screen";
import { Amount, FieldCode } from "@/components/data-marks";
import { YearBand } from "@/components/year-band";
import { formatAmount, formatEuro, plural } from "@/lib/format";
import {
  AKTIVITAETEN,
  ANLAGEN,
  BELEGE,
  JAHRESWERTE,
  OFFENE_BELEGE,
  PAUSCHALEN,
  PRUEFMELDUNGEN,
  STEUERJAHR,
  SUMMEN,
  type Anlage,
} from "@/lib/mock/tax-year";

export const metadata: Metadata = { title: "Übersicht" };

const ANLAGE_KEYS: readonly Anlage[] = ["N", "KAP", "SO"];
const FEHLER = PRUEFMELDUNGEN.filter((meldung) => meldung.schweregrad === "fehler").length;
const HINWEISE = PRUEFMELDUNGEN.length - FEHLER;
const UEBER_PAUSCHBETRAG = Math.round((SUMMEN.N - JAHRESWERTE.arbeitnehmerPauschbetrag) * 100) / 100;

function belegeIn(anlage: Anlage): number {
  return BELEGE.filter((beleg) => beleg.anlage === anlage).length;
}

/** Die drei Stationen einer Erklärung. Die Reihenfolge ist fachlich fest. */
const STATIONEN = [
  {
    titel: "Erfassen",
    stand: `${plural(BELEGE.length, "Eintrag", "Einträge")}, ${OFFENE_BELEGE} ohne Zuordnung`,
    href: "/app/belege",
    link: "Belege ansehen",
    status: "erledigt",
  },
  {
    titel: "Prüfen",
    stand: `${plural(FEHLER, "Fehler", "Fehler")}, ${plural(HINWEISE, "Hinweis", "Hinweise")}`,
    href: "/app/erklaerung",
    link: "Zur ELSTER-Prüfung",
    status: "aktuell",
  },
  {
    titel: "Übermitteln",
    stand: "Möglich, sobald kein Fehler mehr offen ist",
    href: null,
    link: null,
    status: "offen",
  },
] as const;

export default function UebersichtPage() {
  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title={`Steuerjahr ${STEUERJAHR}`}
        subtitle={`Deine Erklärung ist in Arbeit. ${plural(FEHLER, "Punkt muss", "Punkte müssen")} vor der Übermittlung erledigt sein.`}
      />

      <ol className="grid rounded-lg border bg-card md:grid-cols-3">
        {STATIONEN.map((station, index) => (
          <li
            key={station.titel}
            aria-current={station.status === "aktuell" ? "step" : undefined}
            className={cn(
              "flex gap-3.5 p-4 sm:p-5",
              index > 0 ? "border-t md:border-t-0 md:border-l" : null,
              station.status === "aktuell" ? "bg-accent-subtle/60" : null,
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-sm font-semibold",
                station.status === "erledigt" && "bg-success-subtle text-success",
                station.status === "aktuell" && "bg-accent text-accent-foreground",
                station.status === "offen" && "bg-muted text-muted-foreground",
              )}
            >
              {station.status === "erledigt" ? <Check className="size-4" strokeWidth={3} /> : index + 1}
            </span>
            <div className="min-w-0">
              <p className="font-semibold">
                {station.titel}
                <span className="sr-only">
                  {station.status === "erledigt"
                    ? ", erledigt"
                    : station.status === "aktuell"
                      ? ", aktueller Schritt"
                      : ""}
                </span>
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">{station.stand}</p>
              {station.href ? (
                <Link
                  href={station.href}
                  className="mt-2 inline-flex items-center gap-0.5 text-sm font-semibold text-accent hover:underline"
                >
                  {station.link}
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <Surface aria-labelledby="jahr-titel">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <SurfaceTitle id="jahr-titel">Das Jahr im Band</SurfaceTitle>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-3 w-5 rounded-sm bg-muted" />
              Einer Anlage zugeordnet
            </li>
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="h-3 w-5 rounded-sm border border-dashed border-input" />
              Ohne Zuordnung
            </li>
          </ul>
        </div>
        <YearBand belege={BELEGE} tone="light" className="mt-5" />
      </Surface>

      <div className="grid gap-6 lg:grid-cols-12">
        <Surface aria-labelledby="offen-titel" className="lg:col-span-7">
          <SurfaceTitle id="offen-titel">Offene Punkte</SurfaceTitle>
          <ul className="mt-3 flex flex-col">
            {PRUEFMELDUNGEN.map((meldung) => {
              const fehler = meldung.schweregrad === "fehler";
              const Icon = fehler ? CircleAlert : Info;
              return (
                <li key={meldung.id} className="border-t first:border-t-0">
                  <Link
                    href={meldung.href ?? "/app/erklaerung"}
                    className="group -mx-2 flex items-start gap-3 rounded-md px-2 py-3.5 transition-colors hover:bg-muted"
                  >
                    <Icon
                      aria-hidden="true"
                      className={cn("mt-0.5 size-5 shrink-0", fehler ? "text-destructive-strong" : "text-warning")}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="font-semibold">{meldung.titel}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-semibold",
                            fehler ? "bg-destructive-subtle text-destructive-strong" : "bg-warning-subtle text-warning",
                          )}
                        >
                          {fehler ? "Fehler" : "Hinweis"}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{meldung.text}</span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Surface>

        <Surface aria-labelledby="anlagen-titel" className="lg:col-span-5">
          <SurfaceTitle id="anlagen-titel">Anlagen</SurfaceTitle>
          <dl className="mt-3 flex flex-col">
            {ANLAGE_KEYS.map((anlage) => (
              <div key={anlage} className="flex items-baseline justify-between gap-4 border-t py-3.5 first:border-t-0">
                <dt>
                  <span className="font-semibold">{ANLAGEN[anlage].titel}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">
                    {ANLAGEN[anlage].summenTitel}, {plural(belegeIn(anlage), "Eintrag", "Einträge")}
                  </span>
                </dt>
                <dd>
                  <Amount value={SUMMEN[anlage]} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-1 border-t pt-3.5 text-sm leading-relaxed text-muted-foreground">
            Die Werbungskosten liegen{" "}
            <span className="font-mono font-medium whitespace-nowrap text-foreground tabular-nums">
              {formatEuro(UEBER_PAUSCHBETRAG)}
            </span>{" "}
            über dem Arbeitnehmer-Pauschbetrag von{" "}
            <span className="font-mono font-medium whitespace-nowrap tabular-nums">
              {formatEuro(JAHRESWERTE.arbeitnehmerPauschbetrag)}
            </span>
            .
          </p>
        </Surface>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Surface aria-labelledby="pauschalen-titel" className="lg:col-span-7">
          <SurfaceTitle id="pauschalen-titel">Pauschalen und Grenzen</SurfaceTitle>
          <ul className="mt-4 flex flex-col gap-5">
            {PAUSCHALEN.map((pauschale) => {
              const wert = pauschale.einheit === "€" ? formatAmount(pauschale.wert) : String(pauschale.wert);
              const grenze = pauschale.einheit === "€" ? formatAmount(pauschale.grenze) : String(pauschale.grenze);
              const anteil = Math.min(100, Math.round((pauschale.wert / pauschale.grenze) * 100));
              return (
                <li key={pauschale.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p id={`${pauschale.id}-titel`} className="font-medium">
                      {pauschale.titel}
                    </p>
                    <p className="font-mono text-sm font-medium tabular-nums">
                      {wert} <span className="text-muted-foreground">von</span> {grenze} {pauschale.einheit}
                    </p>
                  </div>
                  <div
                    role="meter"
                    aria-labelledby={`${pauschale.id}-titel`}
                    aria-valuemin={0}
                    aria-valuemax={pauschale.grenze}
                    aria-valuenow={pauschale.wert}
                    aria-valuetext={`${wert} von ${grenze} ${pauschale.einheit}`}
                    className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div className="h-full rounded-full bg-accent" style={{ width: `${anteil}%` }} />
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">{pauschale.hinweis}</p>
                </li>
              );
            })}
          </ul>
        </Surface>

        <Surface aria-labelledby="aktivitaet-titel" className="lg:col-span-5">
          <SurfaceTitle id="aktivitaet-titel">Zuletzt erfasst</SurfaceTitle>
          <ul className="mt-3 flex flex-col">
            {AKTIVITAETEN.map((eintrag) => (
              <li key={eintrag.id} className="flex items-baseline justify-between gap-4 border-t py-3 first:border-t-0">
                <div className="min-w-0">
                  <p className="leading-snug">{eintrag.text}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                    <span className="font-mono text-xs tabular-nums">{eintrag.zeit}</span>
                    <span>über {eintrag.quelle}</span>
                  </p>
                </div>
                {eintrag.betrag === null ? null : <Amount value={eintrag.betrag} className="text-sm" />}
              </li>
            ))}
          </ul>
          <p className="mt-1 flex items-center gap-2 border-t pt-3.5 text-sm text-muted-foreground">
            Erfasst über den Connector
            <FieldCode code="/mcp" />
          </p>
        </Surface>
      </div>
    </div>
  );
}
