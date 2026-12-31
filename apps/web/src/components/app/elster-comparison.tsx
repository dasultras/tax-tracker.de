import { differingKeys } from "@tax-tracker/shared/steuer/edaten";
import { cn } from "cn";
import { ChevronDown, CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Amount } from "@/components/data-marks";
import { Button } from "@/components/ui/button";
import { formatEuro } from "@/lib/format";
import type { Beleg, Vorschlag } from "./elster-import";
import type { Answer, resolveMatches } from "./elster-matches";
import { ENTRY_FIELDS, type EntryFieldSpec } from "./entry-fields";

const questions = {
  lstb: ["Ist das derselbe Job?", "Ja, derselbe"],
  "vor.kv_meldung": ["Ist das dieselbe Versicherung?", "Ja, dieselbe"],
  "est1a.lohnersatz": ["Ist das dieselbe Leistung?", "Ja, dieselbe"],
};
const labels: Record<string, string> = {
  brutto_cent: "Bruttolohn",
  lohnsteuer_cent: "Lohnsteuer",
  rv_ag_cent: "Rentenversicherung, Arbeitgeber",
  rv_an_cent: "Rentenversicherung, Arbeitnehmer",
  kv_an_cent: "Krankenversicherung, Arbeitnehmer",
  pv_an_cent: "Pflegeversicherung, Arbeitnehmer",
  av_an_cent: "Arbeitslosenversicherung, Arbeitnehmer",
  betrag_cent: "Betrag",
  kv_basis_cent: "Basisbeitrag GKV",
  pv_cent: "Pflegebeitrag",
  kv_zuschuss_24a_cent: "Zuschuss zur gesetzlichen KV",
  kv_zuschuss_24b_cent: "Zuschuss zur privaten KV und PV",
  kv_zuschuss_24c_cent: "Zuschuss zur gesetzlichen PV",
  ausland: "Leistung aus EU, EWR oder Schweiz",
};

function source({ entry, titel }: Beleg) {
  return entry?.kind === "lstb" ? entry.payload.arbeitgeber_label : titel;
}

function display(value: unknown, type: EntryFieldSpec["type"]) {
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (value === undefined) return "fehlt";
  return type === "euro" ? formatEuro(Number(value) / 100) : String(value);
}

type Props = {
  jahr: number;
  matches: ReturnType<typeof resolveMatches<Vorschlag>>;
  belege: Beleg[];
  omitted: Set<string>;
  onSelect: (id: string, selected: boolean) => void;
  onAnswer: (id: string, answer?: Answer) => void;
};

export function ElsterComparison({ jahr, matches, belege, omitted, onSelect, onAnswer }: Props) {
  const [expanded, setExpanded] = useState(new Set<string>());
  const container = useRef<HTMLDivElement>(null);
  const focusGroup = useRef<HTMLTableSectionElement | null>(null);
  useEffect(() => {
    container.current?.focus();
  }, []);
  useEffect(() => {
    focusGroup.current?.querySelector<HTMLElement>("input, [data-answer]")?.focus();
    focusGroup.current = null;
  });
  const allEqual = matches.length > 0 && matches.every(({ status }) => status === "gleich");
  const unclear = matches.some(({ proposal }) => proposal.status === "unklar");
  const skipped = belege.filter((beleg) => beleg.status === "nicht_uebernehmbar");
  const ignored = [
    ...new Set(skipped.filter((beleg) => !beleg.sparzulagePruefen && beleg.grund === null).map((beleg) => beleg.titel)),
  ];
  const manual = belege.flatMap((beleg) =>
    beleg.nichtUebernommen.map((value, position) => ({ value, beleg, key: `${beleg.id}-${position}` })),
  );
  const reasons = skipped.filter((beleg) => beleg.grund);
  const check = <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success" />;
  return (
    <div
      ref={container}
      tabIndex={-1}
      role="region"
      aria-label="Bescheinigungen"
      className="wrap-anywhere outline-none [--pad:14px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent @min-[480px]:[--pad:20px] [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-accent"
    >
      {allEqual && (
        <h3 className="flex items-center gap-2 px-(--pad) py-3 text-[15px] font-bold">
          {check}Alles stimmt mit ELSTER überein
        </h3>
      )}
      {skipped.some((beleg) => beleg.sparzulagePruefen) && (
        <p className="px-(--pad) py-3 text-sm">
          VL-Bescheinigung vorhanden.{" "}
          <a
            href={`/app?jahr=${jahr}&feld=antraege.spar_zulage`}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent underline underline-offset-4"
          >
            Sparzulage prüfen
          </a>
        </p>
      )}
      {matches.length > 0 && (
        <table
          aria-label="Bescheinigungen vergleichen"
          className={cn(
            "w-full table-fixed border-separate border-spacing-0 text-right [--own:96px] [--report:clamp(110px,30cqw,138px)] @min-[480px]:[--own:105px] @min-[480px]:[--report:140px] @min-[560px]:[--own:116px] [&_tr>:first-child]:pl-(--pad) [&_tr>:first-child]:text-left [&_tr>:last-child]:pr-(--pad) [&_tr>:nth-child(2):not(:last-child)]:px-1 @min-[480px]:[&_tr>:nth-child(2):not(:last-child)]:px-1.5 @min-[600px]:[&_tr>:nth-child(2):not(:last-child)]:px-3",
            unclear ? "@min-[560px]:[--report:220px]" : "@min-[560px]:[--report:191px]",
          )}
        >
          <colgroup>
            <col />
            <col className="w-(--own)" />
            <col className="w-(--report)" />
          </colgroup>
          {(!allEqual || expanded.size > 0) && (
            <thead className="sticky top-0 z-10 bg-popover text-xs text-muted-foreground">
              <tr className="h-9 [&_th]:font-semibold">
                <th scope="col">Angabe</th>
                <th scope="col">Dein Eintrag</th>
                <th scope="col">ELSTER</th>
              </tr>
            </thead>
          )}
          {matches.map(({ proposal, status, own, answer }) => {
            const { id, entry, titel } = proposal;
            const title = own?.titel ?? source(proposal);
            const fresh = status === "neu";
            const pending = status === "unklar";
            const equal = status === "gleich";
            const selected = !omitted.has(id);
            const open = expanded.has(id);
            const [question, yes] = questions[entry.kind];
            const diff = own ? differingKeys(own.payload, entry.payload) : [];
            const specs: readonly EntryFieldSpec[] = ENTRY_FIELDS[entry.kind];
            const rows = specs.flatMap(({ name, label, type, nr }) => {
              const key = name.slice("payload.".length);
              if (key === "wahl_cent" || (fresh && key === "arbeitgeber_label")) return [];
              const left: unknown = own && Reflect.get(own.payload, key);
              const right: unknown = Reflect.get(entry.payload, key);
              const changed = diff.includes(key) || (key === "arbeitgeber_label" && diff.length > 0);
              if (!changed && (fresh ? !right : left === undefined && right === undefined)) return [];
              return [{ key, label: labels[key] ?? label, type, nr, left, right, changed }];
            });
            const visible = fresh ? rows.slice(0, rows.length > 3 ? 2 : 3) : rows.filter((row) => row.changed);
            const extra = fresh ? rows.slice(visible.length) : rows.filter((row) => !row.changed);
            function toggle() {
              const next = new Set(expanded);
              if (open) next.delete(id);
              else next.add(id);
              setExpanded(next);
            }
            function decide(button: HTMLButtonElement, next?: Answer) {
              focusGroup.current = button.closest("tbody");
              if (open) toggle();
              onAnswer(id, next);
            }
            function renderRow({ key, label, type, nr, left, right, changed }: (typeof rows)[number]) {
              const interactive = !pending && !equal && (fresh || changed);
              const short = label.replace("versicherung", "vers.").replace("Arbeitslosenvers.", "Arbeitsl.vers.");
              const cell = (report: boolean, value: unknown) => (
                <td
                  key={String(report)}
                  onClick={interactive ? () => onSelect(id, report) : undefined}
                  className={cn(
                    "py-1 text-[13px] text-balance @min-[480px]:text-sm",
                    report && "pl-1.5",
                    typeof value === "number" && "font-mono tabular-nums",
                    interactive && "cursor-pointer underline-offset-3 hover:underline motion-safe:transition-colors",
                    interactive && report === selected
                      ? "bg-accent-subtle font-semibold"
                      : pending && changed
                        ? key === "arbeitgeber_label" && "font-semibold"
                        : "text-muted-foreground",
                  )}
                >
                  {fresh && !report ? null : display(value, type)}
                </td>
              );
              return (
                <tr
                  key={key}
                  className="h-10 leading-[17px] @min-[480px]:h-[33px] [&+tr[data-value]>*]:border-t [&+tr[data-value]>*]:border-border/60"
                  data-value=""
                >
                  <th
                    scope="row"
                    className="py-1 pr-1 text-xs font-normal @max-[480px]:tracking-tight @min-[480px]:text-[13px] @min-[640px]:text-sm"
                  >
                    {short === label ? (
                      label
                    ) : (
                      <>
                        <span className="@min-[640px]:hidden">{short}</span>
                        <span className="hidden @min-[640px]:inline">{label}</span>
                      </>
                    )}
                    {nr && (
                      <span className="ml-1 hidden text-xs whitespace-nowrap text-muted-foreground @min-[480px]:inline">
                        Z. {nr}
                      </span>
                    )}
                  </th>
                  {cell(false, left)}
                  {cell(true, right)}
                </tr>
              );
            }
            const arrow = (
              <ChevronDown
                aria-hidden="true"
                className={cn("size-4 shrink-0", equal ? open && "rotate-180" : !open && "-rotate-90")}
              />
            );
            const subtitle = title !== titel ? titel : null;
            return (
              <tbody key={id}>
                {equal ? (
                  <tr>
                    <td colSpan={3} className="border-t">
                      <button
                        className="flex min-h-[49px] w-full items-center gap-1.5 py-1 text-left text-[13px] font-medium text-muted-foreground hover:underline @min-[480px]:gap-2"
                        aria-expanded={open}
                        onClick={toggle}
                      >
                        {check}
                        <span className="mr-auto">
                          <strong className="text-sm text-foreground">{title}</strong>
                          {subtitle && (
                            <span className="block text-xs font-normal @min-[700px]:ml-2 @min-[700px]:inline">
                              {subtitle}
                            </span>
                          )}
                        </span>
                        {!allEqual && <span className="whitespace-nowrap">Alles gleich</span>}
                        {arrow}
                      </button>
                    </td>
                  </tr>
                ) : (
                  <tr className="h-[54px] bg-background [&>*]:border-y">
                    <th
                      scope="rowgroup"
                      colSpan={pending ? 3 : 2}
                      className={cn(
                        "py-1 pr-1 font-bold @min-[480px]:text-[15px]",
                        !pending &&
                          !selected &&
                          "bg-[linear-gradient(to_left,var(--accent-subtle)_var(--own),transparent_var(--own))]",
                      )}
                    >
                      <div className="flex flex-col justify-between gap-2 @min-[560px]:flex-row @min-[560px]:items-center">
                        <div>
                          {title}{" "}
                          {fresh && (
                            <span className="inline-block rounded-md bg-accent-subtle px-1.5 py-px align-middle text-xs font-semibold text-accent">
                              Neu
                            </span>
                          )}
                          <div className="text-[12.5px] font-normal text-muted-foreground">
                            {subtitle}
                            {answer && (
                              <button
                                className="relative min-h-5 px-1.5 font-semibold text-accent before:absolute before:inset-x-0 before:-inset-y-2.5 hover:underline"
                                aria-label="Zuordnung ändern"
                                onClick={(event) => decide(event.currentTarget)}
                              >
                                Ändern
                              </button>
                            )}
                          </div>
                        </div>
                        {pending && own && (
                          <div
                            role="group"
                            aria-label={question}
                            className="text-sm leading-[18px] font-semibold @min-[560px]:shrink-0 @min-[560px]:text-right"
                          >
                            {question}
                            <div className="my-1 flex flex-wrap justify-end gap-2 @min-[560px]:my-0.5 [&_button]:grow [&_button]:bg-popover [&_button]:px-1.5 [&_button]:text-[13px] [&_button]:font-semibold [&_button]:text-accent @min-[480px]:[&_button]:px-3 @min-[560px]:[&_button]:grow-0 [&_button:hover]:bg-muted">
                              <Button
                                data-answer=""
                                variant="outline"
                                onClick={(event) =>
                                  decide(event.currentTarget, { confirmed: own.id, rejected: answer?.rejected ?? [] })
                                }
                              >
                                {yes}
                              </Button>
                              <Button
                                variant="outline"
                                onClick={(event) =>
                                  decide(event.currentTarget, { rejected: [...(answer?.rejected ?? []), own.id] })
                                }
                              >
                                Nein, neu aufnehmen
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </th>
                    {!pending && (
                      <td className={cn(selected && "bg-accent-subtle")}>
                        <label className="flex min-h-10 cursor-pointer items-center justify-end gap-2 text-xs font-semibold text-accent">
                          <span className="hidden @min-[390px]:inline">Übernehmen</span>
                          <input
                            type="checkbox"
                            className="size-[18px] shrink-0 cursor-pointer accent-accent"
                            aria-label={`${title}: Werte von ELSTER übernehmen`}
                            checked={selected}
                            onChange={(event) => onSelect(id, event.target.checked)}
                          />
                        </label>
                      </td>
                    )}
                  </tr>
                )}
                {visible.map(renderRow)}
                {!equal && extra.length > 0 && (
                  <tr>
                    <td colSpan={3}>
                      <button
                        className="flex min-h-10 items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-accent hover:underline @min-[480px]:min-h-9"
                        aria-expanded={open}
                        onClick={toggle}
                      >
                        {arrow}
                        {extra.length}{" "}
                        {fresh ? "weitere Werte" : extra.length === 1 ? "Wert ist gleich" : "Werte sind gleich"}
                      </button>
                    </td>
                  </tr>
                )}
                {open && extra.map(renderRow)}
              </tbody>
            );
          })}
        </table>
      )}
      {(manual.length > 0 || reasons.length > 0 || ignored.length > 0) && (
        <aside className="border-t px-(--pad) pb-2 text-[13px] @min-[480px]:text-sm">
          {(manual.length > 0 || reasons.length > 0) && (
            <h3 className="flex min-h-10 items-center font-bold">Das kann Tax-Tracker noch nicht übernehmen</h3>
          )}
          {manual.map(({ value, beleg, key }) => (
            <div key={key} className="flex items-baseline justify-between gap-2">
              <span>
                {value.label} <span className="text-[12.5px] text-muted-foreground">· {source(beleg)}</span>
              </span>
              {"cent" in value ? (
                <Amount value={value.cent / 100} className="font-normal" />
              ) : (
                <span>{value.text}</span>
              )}
            </div>
          ))}
          {reasons.map(({ id, titel, grund }) => (
            <p key={id} className="py-1">
              <strong>{titel}</strong> {grund}
            </p>
          ))}
          {ignored.length > 0 && (
            <p className="mt-1 text-[13px] text-muted-foreground">Nicht übernommen: {ignored.join(", ")}</p>
          )}
        </aside>
      )}
    </div>
  );
}
