"use client";

import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useDeferredValue, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { documentDownloadHref, DocumentUpload } from "@/components/app/document-upload";
import { ENTRY_LABELS, SELECT_CLASS, type StaettenOptions } from "@/components/app/entry-fields";
import { EntryForm } from "@/components/app/entry-form";
import { ScreenHeader } from "@/components/app/screen";
import { Amount, HerkunftMark } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getBrowserApi } from "@/lib/api-client";
import { formatDate, plural } from "@/lib/format";
import { entryGroupDefaults, isEntryGroup, type BelegFilter } from "./entry-filter";

type EntryRow = Entry & { id: string; amountCent: number | null };
type SortKey = "datum" | "amountCent";

const filters = [
  { value: "alle", label: "Alle" },
  { value: "offen", label: "Ohne Zuordnung" },
  { value: "lstb", label: "Lohnsteuerbescheinigungen" },
  { value: "n", label: "Werbungskosten" },
  { value: "kap", label: "Kapitalerträge" },
  { value: "so", label: "Krypto" },
  { value: "sa", label: "Sonderausgaben" },
  { value: "vor", label: "Vorsorgeaufwand" },
  { value: "est1a", label: "ESt 1 A" },
] as const;

function matchesFilter(entry: Pick<Entry, "kind">, filter: BelegFilter): boolean {
  if (filter === "alle") return true;
  if (isEntryGroup(filter)) return entry.kind.startsWith(`${filter}.`);
  return entry.kind === filter;
}

export function BelegeView({
  entries,
  documents,
  staetten,
  jahr,
  filter,
  locked,
  yearSwitcher,
  notice,
}: {
  entries: readonly EntryRow[];
  documents: DocumentList["documents"] | null;
  staetten: StaettenOptions;
  jahr: SupportedTaxYear;
  filter: BelegFilter;
  locked: boolean;
  yearSwitcher: ReactNode;
  notice: ReactNode;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const needle = useDeferredValue(query).trim().toLowerCase();
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "datum", descending: true });
  const [editor, setEditor] = useState<{ entry?: EntryRow } | null>(null);
  const [deleting, startDelete] = useTransition();
  const editorTrigger = useRef<HTMLButtonElement>(null);
  const documentsById = new Map(documents?.map((document) => [document.id, document]));

  const rows = entries
    .filter(
      (entry) =>
        matchesFilter(entry, filter) &&
        (entry.titel.toLowerCase().includes(needle) || ENTRY_LABELS[entry.kind].toLowerCase().includes(needle)),
    )
    .toSorted((a, b) => {
      const order =
        sort.key === "datum"
          ? (a.datum ?? "").localeCompare(b.datum ?? "")
          : (a.amountCent ?? -1) - (b.amountCent ?? -1);
      return sort.descending ? -order : order;
    });

  const filterHref = (value: BelegFilter) => ({
    pathname: "/app/belege",
    query: { jahr, ...(value === "alle" ? {} : { filter: value }) },
  });

  function deleteEntry(entry: EntryRow) {
    if (!window.confirm(`„${entry.titel}“ endgültig löschen?`)) return;
    startDelete(async () => {
      const { error } = await getBrowserApi().api.v1.years({ jahr }).entries({ id: entry.id }).delete();
      if (error) {
        toast.error(error.status === 409 ? "Das Steuerjahr wurde inzwischen übermittelt." : "Löschen fehlgeschlagen.");
      } else {
        toast.success("Eintrag gelöscht.");
      }
      router.refresh();
    });
  }

  function sortHeader(key: SortKey, label: string, className: string) {
    const active = sort.key === key;
    const Icon = active ? (sort.descending ? ArrowDown : ArrowUp) : ArrowUpDown;
    return (
      <TableHead className={className} aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}>
        <Button variant="ghost" size="sm" onClick={() => setSort({ key, descending: !active || !sort.descending })}>
          {label}
          <Icon aria-hidden="true" />
        </Button>
      </TableHead>
    );
  }

  const initialKind = isEntryGroup(filter) ? entryGroupDefaults[filter] : filter === "alle" ? "offen" : filter;
  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title="Belege" subtitle={`${plural(entries.length, "Eintrag", "Einträge")} für ${jahr}`}>
        <div className="flex flex-wrap items-center gap-3">
          {yearSwitcher}
          <Button
            variant="accent"
            size="lg"
            disabled={locked}
            onClick={(event) => {
              editorTrigger.current = event.currentTarget;
              setEditor({});
            }}
          >
            <Plus aria-hidden="true" />
            Eintrag erfassen
          </Button>
        </div>
      </ScreenHeader>
      {notice}
      <DocumentUpload documents={documents} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Belege filtern" className="flex flex-wrap items-center gap-1.5">
          {filters.map(({ value, label }) => (
            <Link
              key={value}
              href={filterHref(value)}
              aria-current={filter === value ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-2 text-sm font-medium",
                filter === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {label}
            </Link>
          ))}
          <select
            aria-label="Werbungskosten nach Art filtern"
            className={cn(SELECT_CLASS, "w-auto max-w-full")}
            value={filter.startsWith("n.") ? filter : "n"}
            onChange={(event) =>
              router.push(`/app/belege?${new URLSearchParams({ jahr: String(jahr), filter: event.target.value })}`)
            }
          >
            <option value="n">Art der Werbungskosten</option>
            {Object.entries(ENTRY_LABELS)
              .filter(([kind]) => kind.startsWith("n."))
              .map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
          </select>
        </nav>
        <div className="relative w-full sm:w-60">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Belege durchsuchen"
            placeholder="Titel oder Eintragsart"
            type="search"
            className="h-9 bg-card pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">
            {entries.length === 0
              ? "Für dieses Steuerjahr sind noch keine Belege erfasst."
              : "Kein Eintrag passt zu deiner Auswahl."}
          </p>
        ) : (
          <Table aria-label={`Belege ${jahr}`}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-full pl-4">Eintrag</TableHead>
                {sortHeader("datum", "Datum", "hidden sm:table-cell")}
                <TableHead className="hidden md:table-cell">Herkunft</TableHead>
                {sortHeader("amountCent", "Betrag", "text-right")}
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">Aktionen</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((entry) => (
                <TableRow key={entry.id} id={`entry-${entry.id}`} className="scroll-mt-24 target:bg-accent-subtle/40">
                  <TableCell className="py-3 pl-4 whitespace-normal">
                    <span className="block font-semibold break-words">{entry.titel}</span>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Badge variant="outline" className="h-auto whitespace-normal">
                        {ENTRY_LABELS[entry.kind]}
                      </Badge>
                      {entry.documentId ? (
                        <Badge asChild variant="outline" className="h-auto max-w-full whitespace-normal">
                          <a href={documentDownloadHref(entry.documentId)} download className="font-mono wrap-anywhere">
                            <Download aria-hidden="true" />
                            {documentsById.get(entry.documentId)?.filename ?? "Belegdatei"}
                            <span className="sr-only"> herunterladen</span>
                          </a>
                        </Badge>
                      ) : null}
                      {entry.datum ? (
                        <span className="text-xs text-muted-foreground sm:hidden">{formatDate(entry.datum)}</span>
                      ) : null}
                      <HerkunftMark herkunft={entry.herkunft} className="text-xs md:hidden" />
                    </div>
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">
                    {entry.datum ? formatDate(entry.datum) : "–"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <HerkunftMark herkunft={entry.herkunft} />
                  </TableCell>
                  <TableCell className="text-right">
                    {entry.amountCent === null ? "–" : <Amount value={entry.amountCent / 100} />}
                  </TableCell>
                  <TableCell className="pr-3">
                    <div className="flex justify-end">
                      <Button
                        aria-label={`${entry.titel} bearbeiten`}
                        variant="ghost"
                        size="icon"
                        disabled={locked || deleting}
                        onClick={(event) => {
                          editorTrigger.current = event.currentTarget;
                          setEditor({ entry });
                        }}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        aria-label={`${entry.titel} löschen`}
                        variant="ghost"
                        size="icon"
                        disabled={locked || deleting}
                        onClick={() => deleteEntry(entry)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Sheet
        open={editor !== null && !locked}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        <SheetContent
          className="w-full gap-0 sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editorTrigger.current?.focus();
          }}
        >
          <SheetHeader className="px-5 py-4 pr-12">
            <SheetTitle>{editor?.entry ? "Eintrag bearbeiten" : "Eintrag erfassen"}</SheetTitle>
            <SheetDescription>Steuerjahr {jahr}</SheetDescription>
          </SheetHeader>
          {editor ? (
            <EntryForm
              jahr={jahr}
              entry={editor.entry}
              documents={documents}
              staetten={staetten}
              initialKind={initialKind}
              onSaved={(kind) => {
                setEditor(null);
                if (!matchesFilter({ kind }, filter)) router.push(`/app/belege?jahr=${jahr}`);
                router.refresh();
              }}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
