import { cn } from "cn";
import type { CSSProperties } from "react";
import { formatAmount, monthOf } from "@/lib/format";
import { MONATE, MONATE_LANG, type Beleg } from "@/lib/mock/tax-year";

interface YearBandProps {
  belege: readonly Beleg[];
  /** `plum` für die dunkle Fläche der Homepage, `light` für Karten in der Web-App */
  tone: "plum" | "light";
  /** Belege, die hervorgehoben werden */
  highlight?: readonly string[];
  /** Füllt das Band einmal beim Laden von Januar bis Dezember */
  animate?: boolean;
  className?: string;
}

const TONES = {
  plum: {
    rule: "border-primary-border",
    ruleActive: "border-accent-subtle",
    label: "text-primary-muted-foreground",
    chip: "bg-primary-raised text-primary-foreground",
    chipActive: "bg-accent-subtle text-accent-subtle-foreground",
    chipOpen: "border border-dashed border-primary-muted-foreground/60 text-primary-muted-foreground",
    tag: "text-primary-muted-foreground",
    // Auf der Homepage teilt sich das Band die Breite mit der Abgabe-Spalte, die Monate sind dort schmaler.
    grid: "lg:gap-x-1",
    chipSize: "lg:px-1 lg:text-[11px]",
  },
  light: {
    rule: "border-border",
    ruleActive: "border-accent",
    label: "text-muted-foreground",
    chip: "bg-muted text-foreground",
    chipActive: "bg-accent text-accent-foreground",
    chipOpen: "border border-dashed border-input text-muted-foreground",
    tag: "text-muted-foreground",
    grid: null,
    chipSize: null,
  },
} as const;

/**
 * Das Steuerjahr als Band: zwölf Monate, darunter jeder erfasste Betrag mit seiner Anlage.
 * Belege ohne Zuordnung stehen gestrichelt im Band, damit offene Punkte im Jahr sichtbar bleiben.
 */
export function YearBand({ belege, tone, highlight, animate = false, className }: YearBandProps) {
  const t = TONES[tone];
  const months: Beleg[][] = MONATE.map(() => []);
  for (const beleg of belege) months[monthOf(beleg.datum)]?.push(beleg);
  const active = new Set(highlight);
  // Laufende Nummer des ersten Eintrags je Monat, damit das Band der Reihe nach einläuft.
  const offsets = months.map((_, month) =>
    months.slice(0, month).reduce((count, entries) => count + entries.length, 0),
  );

  return (
    <div className={cn("grid grid-cols-3 gap-x-2 gap-y-6 sm:grid-cols-6 lg:grid-cols-12", t.grid, className)}>
      {months.map((entries, month) => {
        const monthActive = entries.some((beleg) => active.has(beleg.id));
        return (
          <div key={MONATE[month]} className={cn("min-h-28 border-t-2 pt-2", monthActive ? t.ruleActive : t.rule)}>
            <p aria-hidden="true" className={cn("text-xs font-semibold", t.label)}>
              {MONATE[month]}
            </p>
            <ul aria-label={`${MONATE_LANG[month]}: ${entries.length} Einträge`} className="mt-2 flex flex-col gap-1">
              {entries.map((beleg, position) => {
                const i = (offsets[month] ?? 0) + position;
                return (
                  <li
                    key={beleg.id}
                    style={animate ? ({ "--band-i": i } as CSSProperties) : undefined}
                    className={cn(
                      "flex items-baseline justify-between gap-1 rounded-sm px-1.5 py-1 font-mono text-xs font-medium tabular-nums",
                      t.chipSize,
                      beleg.anlage === null ? t.chipOpen : active.has(beleg.id) ? t.chipActive : t.chip,
                      animate ? "band-land" : null,
                    )}
                  >
                    <span className="sr-only">
                      {beleg.titel}, {beleg.anlage === null ? "ohne Zuordnung" : `Anlage ${beleg.anlage}`},
                    </span>
                    <span aria-hidden="true" className={active.has(beleg.id) ? undefined : t.tag}>
                      {beleg.anlage}
                    </span>
                    <span>{formatAmount(beleg.betrag)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
