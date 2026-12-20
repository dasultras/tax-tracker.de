import type { CommuteDistance } from "@tax-tracker/shared/contracts/profile";
import { formatGermanDate } from "@tax-tracker/shared/german-date";
import { pendlerStreckenImJahr } from "@tax-tracker/shared/steuer/kalender";
import { Fragment } from "react";
import { commuteKm, type WohnortOption } from "@/components/app/profile-values";
import { cn } from "cn";

type Lane = { id: string; label: string; von: string; bis?: string };

const laneColors = ["#6b143c", "#220b1e", "#b05a82", "#9c8296"];

export function staetteColor(index: number): string {
  return laneColors[index % laneColors.length]!;
}

function laneText(row: Lane | WohnortOption): string {
  const { von, bis } = row;
  const label = "name" in row ? row.name : row.label;
  if (!von) return bis ? `${label} bis ${formatGermanDate(bis)}` : label;
  return `${label} ${bis ? `${formatGermanDate(von)} bis ${formatGermanDate(bis)}` : `seit ${formatGermanDate(von)}`}`;
}

export function StaettenTimeline({
  lanes,
  wohnorte,
  jahr,
  today,
  commuteDistances,
}: {
  lanes: Lane[];
  wohnorte: WohnortOption[];
  jahr: number;
  today: string;
  commuteDistances: CommuteDistance[];
}) {
  if (!lanes.length && !wohnorte.length) return null;
  const routes = wohnorte.length ? pendlerStreckenImJahr(jahr, lanes, wohnorte) : [];
  const rows = [...wohnorte, ...lanes];
  const colorAt = (index: number) => (index < wohnorte.length ? "#48746a" : staetteColor(index - wohnorte.length));
  const years = [
    jahr,
    Number(today.slice(0, 4)),
    ...rows.flatMap(({ von, bis }) => [von, bis].flatMap((date) => (date ? [Number(date.slice(0, 4))] : []))),
  ];
  const first = Math.min(...years);
  const last = Math.max(...years);
  const start = Date.parse(`${first}-01-01`);
  const span = Date.parse(`${last + 1}-01-01`) - start;
  const offset = (date: string) => ((Date.parse(date) - start) / span) * 100;
  const columns = Array.from({ length: last - first + 1 }, (_, index) => first + index);

  return (
    <>
      <figure className="grid gap-2.5 rounded-lg border bg-background px-3.5 py-3">
        <figcaption className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-muted-foreground">
          {wohnorte.length ? "Wohnorte" : "Arbeitsverhältnisse"}
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[3px] bg-accent-subtle ring-1 ring-accent ring-inset"
            />
            Steuerjahr {jahr}
          </span>
        </figcaption>
        <div role="img" aria-label={rows.map(laneText).join(", ")} className="flex gap-2.5">
          <div aria-hidden="true" className="grid w-28 shrink-0 auto-rows-[18px] gap-1.5 pt-5 sm:w-44">
            {rows.map(({ id, label, bis }, index) => (
              <Fragment key={index < wohnorte.length ? `home-${id}` : `work-${id}`}>
                {wohnorte.length > 0 && index === wohnorte.length && (
                  <span className="text-xs font-semibold text-muted-foreground">Arbeitsverhältnisse</span>
                )}
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-1.5 text-xs font-semibold",
                    bis && bis < today && "text-muted-foreground",
                  )}
                >
                  <i className="size-2 shrink-0 rounded-[2px]" style={{ background: colorAt(index) }} />
                  <span className="truncate" title={label}>
                    {label || `Stätte ${index + 1}`}
                  </span>
                </span>
              </Fragment>
            ))}
          </div>
          <div aria-hidden="true" className="relative min-w-0 flex-1">
            <span
              className="absolute inset-y-0 rounded bg-accent-subtle"
              style={{ left: `${offset(`${jahr}-01-01`)}%`, width: `${100 / columns.length}%` }}
            />
            <div className="relative grid gap-1.5">
              <div
                className="grid h-3.5 font-mono text-[11px] leading-3.5 text-muted-foreground"
                style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
              >
                {columns.map((year) => (
                  <span key={year} className="truncate border-l pl-1">
                    {year}
                  </span>
                ))}
              </div>
              {rows.map(({ id, von, bis }, index) => {
                const color = colorAt(index);
                const left = von ? offset(von) : 0;
                const right = bis ? offset(bis) + (index < wohnorte.length ? (86400000 / span) * 100 : 0) : 100;
                return (
                  <Fragment key={index < wohnorte.length ? `home-${id}` : `work-${id}`}>
                    {wohnorte.length > 0 && index === wohnorte.length && <div className="h-[18px]" />}
                    <div className="relative h-[18px]">
                      <span
                        className={cn("absolute top-[3px] h-3", bis ? "rounded-full" : "rounded-l-full")}
                        style={{
                          left: `${left}%`,
                          width: `${Math.max(right - left, 0.8)}%`,
                          background: bis ? color : `linear-gradient(to right, ${color} 78%, ${color}00)`,
                        }}
                      />
                    </div>
                  </Fragment>
                );
              })}
            </div>
            {wohnorte.map(
              ({ id, von }) =>
                von && (
                  <span
                    key={id}
                    className="absolute inset-y-0 border-l border-dashed border-foreground/35"
                    style={{ left: `${offset(von)}%` }}
                  />
                ),
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Je Arbeitsverhältnis gibt es höchstens eine erste Tätigkeitsstätte. Ohne Enddatum läuft der Balken offen
          weiter.
        </p>
      </figure>
      {routes.length > 0 && (
        <section className="grid gap-2 text-sm">
          <h3 className="font-semibold">Pendlerstrecken im Steuerjahr {jahr}</h3>
          <ul className="grid divide-y">
            {routes.map(({ staette_id, wohnort_id, von, bis }) => {
              const km = commuteKm(commuteDistances, staette_id, wohnort_id);
              return (
                <li
                  key={JSON.stringify([staette_id, wohnort_id])}
                  className="flex flex-wrap justify-between gap-2 py-2"
                >
                  <span>
                    {wohnorte.find((home) => home.id === wohnort_id)?.label} →{" "}
                    {lanes.find((lane) => lane.id === staette_id)?.label}
                  </span>
                  <span className="ml-auto flex gap-4 font-mono whitespace-nowrap text-muted-foreground tabular-nums">
                    <span>
                      {formatGermanDate(von)?.slice(0, 6)}–{formatGermanDate(bis)?.slice(0, 6)}
                    </span>
                    {km !== undefined && <span className="min-w-12 text-right">{km} km</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
