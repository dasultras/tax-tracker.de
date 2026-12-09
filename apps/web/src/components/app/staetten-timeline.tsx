import { formatGermanDate } from "@tax-tracker/shared/german-date";
import { cn } from "cn";

type Lane = { id: string; label: string; von: string; bis?: string };

const laneColors = ["#6b143c", "#220b1e", "#b05a82", "#9c8296"];

export function staetteColor(index: number): string {
  return laneColors[index % laneColors.length]!;
}

function laneText({ label, von, bis }: Lane): string {
  return `${label} ${bis ? `${formatGermanDate(von)} bis ${formatGermanDate(bis)}` : `seit ${formatGermanDate(von)}`}`;
}

export function StaettenTimeline({ lanes, jahr, today }: { lanes: Lane[]; jahr: number; today: string }) {
  if (!lanes.length) return null;
  const years = [
    jahr,
    Number(today.slice(0, 4)),
    ...lanes.flatMap(({ von, bis }) => [von, bis ?? von].map((date) => Number(date.slice(0, 4)))),
  ];
  const first = Math.min(...years);
  const last = Math.max(...years);
  const start = Date.parse(`${first}-01-01`);
  const span = Date.parse(`${last + 1}-01-01`) - start;
  const offset = (date: string) => ((Date.parse(date) - start) / span) * 100;
  const columns = Array.from({ length: last - first + 1 }, (_, index) => first + index);

  return (
    <figure className="grid gap-2.5 rounded-lg border bg-background px-3.5 py-3">
      <figcaption className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-muted-foreground">
        Arbeitsverhältnisse
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-accent-subtle ring-1 ring-accent ring-inset" />
          Steuerjahr {jahr}
        </span>
      </figcaption>
      <div role="img" aria-label={lanes.map(laneText).join(", ")} className="flex gap-2.5">
        <div aria-hidden="true" className="grid w-28 shrink-0 auto-rows-[18px] gap-1.5 pt-5 sm:w-36">
          {lanes.map(({ id, label, bis }, index) => (
            <span
              key={id}
              className={cn(
                "flex min-w-0 items-center gap-1.5 text-xs font-semibold",
                bis && bis < today && "text-muted-foreground",
              )}
            >
              <i className="size-2 shrink-0 rounded-[2px]" style={{ background: staetteColor(index) }} />
              <span className="truncate">{label || `Stätte ${index + 1}`}</span>
            </span>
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
            {lanes.map(({ id, von, bis }, index) => {
              const color = staetteColor(index);
              const left = offset(von);
              const right = bis ? offset(bis) : 100;
              return (
                <div key={id} className="relative h-[18px]">
                  <span
                    className={cn("absolute top-[3px] h-3", bis ? "rounded-full" : "rounded-l-full")}
                    style={{
                      left: `${left}%`,
                      width: `${Math.max(right - left, 0.8)}%`,
                      background: bis ? color : `linear-gradient(to right, ${color} 78%, ${color}00)`,
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Je Arbeitsverhältnis gibt es höchstens eine erste Tätigkeitsstätte. Ohne Enddatum läuft der Balken offen weiter.
      </p>
    </figure>
  );
}
