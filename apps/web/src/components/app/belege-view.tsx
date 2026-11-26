"use client";

import { cn } from "cn";
import { ArrowDown, ArrowUp, ArrowUpDown, Search, Upload } from "lucide-react";
import { useDeferredValue, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ScreenHeader } from "@/components/app/screen";
import { Amount, FieldCode, HerkunftMark } from "@/components/data-marks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDate, plural } from "@/lib/format";
import { ANLAGEN, HERKUNFT, KATEGORIEN, ZUORDNUNG, type Anlage, type Beleg, type Kategorie } from "@/lib/mock/tax-year";

export type BelegFilter = "alle" | "offen" | Anlage;
type SortKey = "datum" | "betrag";
interface Sort {
  key: SortKey;
  dir: "asc" | "desc";
}

const FILTERS: readonly { value: BelegFilter; label: string }[] = [
  { value: "alle", label: "Alle" },
  { value: "offen", label: "Ohne Zuordnung" },
  { value: "N", label: "Anlage N" },
  { value: "KAP", label: "Anlage KAP" },
  { value: "SO", label: "Anlage SO" },
];

function matchesFilter(beleg: Beleg, filter: BelegFilter): boolean {
  if (filter === "alle") return true;
  if (filter === "offen") return beleg.anlage === null;
  return beleg.anlage === filter;
}

/** `329,00`, `329.5` oder `1.482,50` werden zu einer Zahl, alles andere zu `null`. */
function parseAmount(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(trimmed)) return null;
  const normalized = trimmed.includes(",") ? trimmed.replaceAll(".", "").replace(",", ".") : trimmed;
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function AnlageBadge({ anlage }: { anlage: Anlage | null }) {
  return anlage === null ? (
    <span className="inline-flex rounded-full border border-dashed border-input px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-muted-foreground">
      Ohne Zuordnung
    </span>
  ) : (
    <span className="inline-flex rounded-full bg-accent-subtle px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-accent-subtle-foreground">
      {ANLAGEN[anlage].titel}
    </span>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TableHead aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "-mx-1.5 inline-flex h-9 items-center gap-1.5 rounded-md px-1.5 font-semibold transition-colors hover:bg-muted",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {label}
        <Icon aria-hidden="true" className="size-3.5" />
      </button>
    </TableHead>
  );
}

function BelegEditor({
  beleg,
  onSave,
  onCancel,
}: {
  beleg: Beleg;
  onSave: (next: Beleg) => void;
  onCancel: () => void;
}) {
  const [betrag, setBetrag] = useState(() => formatAmount(beleg.betrag));
  const [kategorie, setKategorie] = useState<Kategorie>(beleg.kategorie);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const zuordnung = ZUORDNUNG[kategorie];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = parseAmount(betrag);
    if (value === null) {
      setError("Gib einen Betrag über null ein, zum Beispiel 329,00.");
      return;
    }
    onSave({
      ...beleg,
      betrag: value,
      kategorie,
      anlage: zuordnung.anlage,
      feld: zuordnung.feld,
      // Wer den Betrag von Hand ändert, ist ab jetzt die Quelle des Werts.
      herkunft: value === beleg.betrag ? beleg.herkunft : "nutzer",
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-betrag`}>Betrag in Euro</Label>
          <Input
            id={`${id}-betrag`}
            value={betrag}
            onChange={(event) => {
              setBetrag(event.target.value);
              setError(null);
            }}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-betrag-fehler` : undefined}
            className="h-11 font-mono text-base tabular-nums md:text-base"
          />
          {error ? (
            <p id={`${id}-betrag-fehler`} role="alert" className="text-sm font-medium text-destructive-strong">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-kategorie`}>Kategorie</Label>
          <Select value={kategorie} onValueChange={(value) => setKategorie(value as Kategorie)}>
            <SelectTrigger id={`${id}-kategorie`} className="h-11 w-full text-base">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KATEGORIEN.map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">Die Kategorie legt Anlage und ELSTER-Feld fest.</p>
        </div>

        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-3 border-t pt-5 text-sm">
          <dt className="text-muted-foreground">Anlage</dt>
          <dd>
            <AnlageBadge anlage={zuordnung.anlage} />
          </dd>
          <dt className="text-muted-foreground">ELSTER-Feld</dt>
          <dd>
            {zuordnung.feld ? <FieldCode code={zuordnung.feld} /> : "Wird nicht übermittelt"}
            {zuordnung.hinweis ? <span className="mt-0.5 block text-muted-foreground">{zuordnung.hinweis}</span> : null}
          </dd>
          <dt className="text-muted-foreground">Herkunft</dt>
          <dd>
            <HerkunftMark herkunft={beleg.herkunft} />
            <span className="mt-0.5 block text-muted-foreground">{HERKUNFT[beleg.herkunft].beschreibung}</span>
          </dd>
          <dt className="text-muted-foreground">Datei</dt>
          <dd className="font-mono text-xs font-medium break-all">{beleg.datei ?? "Keine, reine Angabe"}</dd>
        </dl>
      </div>

      <SheetFooter className="border-t">
        <Button type="submit" variant="accent" size="xl">
          Änderungen speichern
        </Button>
        <Button type="button" variant="outline" size="xl" onClick={onCancel}>
          Abbrechen
        </Button>
      </SheetFooter>
    </form>
  );
}

export function BelegeView({
  belege: initial,
  initialFilter,
}: {
  belege: readonly Beleg[];
  initialFilter: BelegFilter;
}) {
  const [belege, setBelege] = useState(initial);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BelegFilter>(initialFilter);
  const [sort, setSort] = useState<Sort>({ key: "datum", dir: "desc" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(query);

  const rows = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    const direction = sort.dir === "asc" ? 1 : -1;
    return belege
      .filter(
        (beleg) =>
          matchesFilter(beleg, filter) &&
          (needle === "" ||
            beleg.titel.toLowerCase().includes(needle) ||
            beleg.kategorie.toLowerCase().includes(needle) ||
            (beleg.datei?.toLowerCase().includes(needle) ?? false)),
      )
      .toSorted((a, b) =>
        sort.key === "betrag" ? (a.betrag - b.betrag) * direction : a.datum.localeCompare(b.datum) * direction,
      );
  }, [belege, deferredQuery, filter, sort]);

  const selected = selectedId === null ? null : (belege.find((beleg) => beleg.id === selectedId) ?? null);
  const offen = belege.filter((beleg) => beleg.anlage === null).length;

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key ? { key, dir: current.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" },
    );
  }

  function save(next: Beleg) {
    setBelege((current) => current.map((beleg) => (beleg.id === next.id ? next : beleg)));
    setSelectedId(null);
    setNotice(`Gespeichert: ${next.titel}.`);
  }

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) setNotice(`„${file.name}“ wurde nicht hochgeladen. In der Demo bleiben Dateien auf deinem Gerät.`);
    event.target.value = "";
  }

  function reset() {
    setQuery("");
    setFilter("alle");
  }

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title="Belege"
        subtitle={`${plural(belege.length, "Eintrag", "Einträge")} im Steuerjahr, ${offen === 0 ? "alle zugeordnet" : `${offen} ohne Zuordnung`}. Wähle einen Eintrag, um ihn zu korrigieren.`}
      >
        <input
          ref={fileInput}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.csv"
          onChange={pickFile}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <Button variant="accent" size="xl" onClick={() => fileInput.current?.click()}>
          <Upload aria-hidden="true" data-icon="inline-start" />
          Beleg hochladen
        </Button>
      </ScreenHeader>

      <p
        aria-live="polite"
        className={cn("rounded-lg bg-accent-subtle px-4 py-3 text-sm font-medium", notice ? null : "hidden")}
      >
        {notice}
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Belege filtern"
          className="-mx-1 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-1 py-1"
        >
          {FILTERS.map((option) => {
            const count = belege.filter((beleg) => matchesFilter(beleg, option.value)).length;
            const active = filter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(option.value)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors",
                  active ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
                <span className={cn("font-mono text-xs tabular-nums", active ? "text-primary-muted-foreground" : null)}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative lg:w-72">
          <Label htmlFor="belege-suche" className="sr-only">
            Belege durchsuchen
          </Label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id="belege-suche"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Titel, Kategorie oder Datei"
            className="h-11 bg-card pl-10 text-base md:text-base"
          />
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <div className="flex flex-col items-start gap-4 p-6 sm:p-10">
            <div>
              <p className="text-lg font-semibold">Kein Eintrag passt zu deiner Auswahl.</p>
              <p className="mt-1 text-muted-foreground">Ändere den Suchbegriff oder zeig wieder alle Belege an.</p>
            </div>
            <Button variant="outline" size="xl" onClick={reset}>
              Filter zurücksetzen
            </Button>
          </div>
        ) : (
          <Table className="text-base">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <SortHeader
                  label="Datum"
                  sortKey="datum"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden pl-4 sm:table-cell sm:pl-5"
                />
                <TableHead className="w-full pl-4 font-semibold text-muted-foreground sm:pl-2">Beleg</TableHead>
                <TableHead className="hidden font-semibold text-muted-foreground lg:table-cell">Kategorie</TableHead>
                <TableHead className="hidden font-semibold text-muted-foreground md:table-cell">Anlage</TableHead>
                <TableHead className="hidden font-semibold text-muted-foreground lg:table-cell">Herkunft</TableHead>
                <SortHeader
                  label="Betrag"
                  sortKey="betrag"
                  sort={sort}
                  onSort={toggleSort}
                  className="pr-4 text-right sm:pr-5"
                />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((beleg) => (
                <TableRow key={beleg.id} onClick={() => setSelectedId(beleg.id)} className="cursor-pointer">
                  <TableCell className="hidden py-3.5 pl-4 font-mono text-sm tabular-nums sm:table-cell sm:pl-5">
                    {formatDate(beleg.datum)}
                  </TableCell>
                  <TableCell className="w-full max-w-0 py-3.5 pl-4 whitespace-normal sm:pl-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(beleg.id);
                      }}
                      className="block max-w-full truncate rounded-sm text-left font-semibold hover:underline"
                    >
                      {beleg.titel}
                    </button>
                    <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">
                      <span className="sm:hidden">{formatDate(beleg.datum)} </span>
                      {beleg.datei ?? "Angabe ohne Datei"}
                    </span>
                    <span className="mt-1.5 block md:hidden">
                      <AnlageBadge anlage={beleg.anlage} />
                    </span>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{beleg.kategorie}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    <AnlageBadge anlage={beleg.anlage} />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <HerkunftMark herkunft={beleg.herkunft} />
                  </TableCell>
                  <TableCell className="pr-4 text-right align-top sm:pr-5 sm:align-middle">
                    <Amount value={beleg.betrag} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Sheet open={selected !== null} onOpenChange={(open) => (open ? undefined : setSelectedId(null))}>
        <SheetContent className="w-full gap-0 sm:max-w-md">
          {selected ? (
            <>
              <SheetHeader className="pr-12">
                <SheetTitle className="text-xl leading-snug font-bold tracking-[-0.02em]">{selected.titel}</SheetTitle>
                <SheetDescription>
                  Erfasst am {formatDate(selected.datum)} über {selected.erfasstUeber}
                </SheetDescription>
              </SheetHeader>
              <BelegEditor key={selected.id} beleg={selected} onSave={save} onCancel={() => setSelectedId(null)} />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
