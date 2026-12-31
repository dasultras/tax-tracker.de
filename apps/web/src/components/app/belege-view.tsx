"use client";

import type { Certificate } from "@tax-tracker/shared/contracts/certificate";
import type { DocumentList } from "@tax-tracker/shared/contracts/document";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import type { CommuteDistance } from "@tax-tracker/shared/contracts/profile";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  FileText,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useDeferredValue, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AssignList, DocumentPreview } from "@/components/app/beleg-inspector";
import { errorMessage } from "@/components/app/certificate-upload";
import {
  type DocumentItem,
  DocumentUpload,
  documentContentHref,
  documentMeta,
  isLoose,
  klasseLabel,
} from "@/components/app/document-upload";
import { ElsterImport } from "@/components/app/elster-import";
import { ENTRY_LABELS, SELECT_CLASS, type StaettenOptions } from "@/components/app/entry-fields";
import { confirmEntryClose, EntryForm } from "@/components/app/entry-form";
import type { WohnortOption } from "@/components/app/profile-values";
import { ScreenHeader } from "@/components/app/screen";
import type { EntryRow } from "@/components/app/tax-year-data";
import { Amount, HerkunftMark } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getBrowserApi } from "@/lib/api-client";
import { formatDate, plural } from "@/lib/format";
import { entryGroupDefaults, isEntryGroup, isNachweisFilter, nachweisFilters, type BelegFilter } from "./entry-filter";

type Row = { entry: EntryRow; document?: undefined } | { entry?: undefined; document: DocumentItem };
type Editor = { entry?: EntryRow; documentId?: string; focusField?: string };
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

const uploadDateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Berlin",
});

const viaLabel = (via: string) => (via === "web" ? "Web" : "KI-Chat");
const HEADER_CHIP =
  "inline-flex h-6 items-center rounded-full border bg-muted/40 px-2.5 text-[11px] font-semibold text-muted-foreground";
const lacksDocument = (entry: Pick<Entry, "herkunft" | "documentId">) =>
  entry.herkunft === "beleg" && !entry.documentId;
const rowId = (row: Row) => (row.entry ? row.entry.id : row.document.id);
const editorOf = (row: Row): Editor => (row.entry ? { entry: row.entry } : { documentId: row.document.id });

function matchesFilter(entry: Pick<Entry, "kind" | "herkunft" | "documentId">, filter: BelegFilter): boolean {
  if (filter === "alle") return true;
  if (filter === "ohne-eintrag") return false;
  if (filter === "belegdatei-fehlt") return lacksDocument(entry);
  if (isEntryGroup(filter)) return entry.kind.startsWith(`${filter}.`);
  return entry.kind === filter;
}

export function BelegeView({
  entries,
  certificates,
  documents,
  commuteDistances,
  wohnorte,
  staetten,
  jahr,
  filter,
  locked,
  notice,
}: {
  entries: readonly EntryRow[];
  certificates: readonly Certificate[] | null;
  documents: DocumentList["documents"] | null;
  commuteDistances: CommuteDistance[];
  wohnorte: readonly WohnortOption[];
  staetten: StaettenOptions;
  jahr: SupportedTaxYear;
  filter: BelegFilter;
  locked: boolean;
  notice: ReactNode;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const needle = useDeferredValue(query).trim().toLowerCase();
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "datum", descending: true });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorUnsaved, setEditorUnsaved] = useState(false);
  const [deleting, startDelete] = useTransition();
  const editorTrigger = useRef<HTMLElement | null>(null);
  const documentsById = new Map(documents?.map((document) => [document.id, document]));
  const looseDocuments = documents?.filter(isLoose) ?? [];
  const nachweisCounts = {
    "ohne-eintrag": looseDocuments.length,
    "belegdatei-fehlt": entries.filter(lacksDocument).length,
  };

  const documentRows: Row[] =
    filter === "alle" || filter === "ohne-eintrag"
      ? looseDocuments
          .filter((document) => document.filename.toLowerCase().includes(needle))
          .map((document) => ({ document }))
      : [];
  const entryRows: Row[] = entries
    .filter(
      (entry) =>
        matchesFilter(entry, filter) &&
        [entry.titel, ENTRY_LABELS[entry.kind], entry.documentId ? documentsById.get(entry.documentId)?.filename : ""]
          .join("\n")
          .toLowerCase()
          .includes(needle),
    )
    .toSorted((a, b) => {
      const order =
        sort.key === "datum"
          ? (a.datum ?? "").localeCompare(b.datum ?? "")
          : (a.amountCent ?? -1) - (b.amountCent ?? -1);
      return sort.descending ? -order : order;
    })
    .map((entry) => ({ entry }));
  const rows = [...documentRows, ...entryRows];

  const editorDocument = editor?.documentId ? documentsById.get(editor.documentId) : undefined;
  const editorIndex = editor
    ? rows.findIndex((row) => rowId(row) === editor.documentId || rowId(row) === editor.entry?.id)
    : -1;
  const previous = rows[editorIndex - 1];
  const following =
    editorIndex >= 0 ? rows.slice(editorIndex + 1).find((row) => rowId(row) !== editor?.entry?.id) : undefined;
  const nav =
    editorIndex >= 0
      ? {
          position: `${editorIndex + 1} von ${rows.length}`,
          prev: previous ? () => setEditor(editorOf(previous)) : undefined,
          next: following ? () => setEditor(editorOf(following)) : undefined,
        }
      : undefined;

  const filterHref = (value: BelegFilter) => ({
    pathname: "/app/belege",
    query: { jahr, ...(value === "alle" ? {} : { filter: value }) },
  });

  function open(next: Editor) {
    editorTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditor(next);
  }

  function deleteEntry(entry: EntryRow) {
    if (!window.confirm(`„${entry.titel}“ endgültig löschen?`)) return;
    startDelete(async () => {
      const { error } = await getBrowserApi().api.v1.years({ jahr }).entries({ id: entry.id }).delete();
      if (error) {
        toast.error(errorMessage(error.value, "Löschen fehlgeschlagen."));
      } else {
        toast.success("Eintrag gelöscht.");
      }
      router.refresh();
    });
  }

  function deleteDocument({ id, filename }: DocumentItem) {
    if (!window.confirm(`„${filename}“ endgültig löschen?`)) return;
    startDelete(async () => {
      const { error } = await getBrowserApi().api.v1.documents({ id }).delete();
      if (error) {
        toast.error(
          error.status === 409 ? "Die Datei ist inzwischen verknüpft und bleibt erhalten." : "Löschen fehlgeschlagen.",
        );
      } else {
        toast.success("Belegdatei gelöscht.");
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

  const initialKind = isEntryGroup(filter)
    ? entryGroupDefaults[filter]
    : filter === "alle" || isNachweisFilter(filter)
      ? "offen"
      : filter;
  const entryForm = (entry?: EntryRow, documentId?: string) => (
    <EntryForm
      key={`${entry?.id ?? "neu"}-${documentId ?? ""}`}
      jahr={jahr}
      entry={entry}
      documentId={documentId}
      locked={locked}
      documents={documents}
      commuteDistances={commuteDistances}
      wohnorte={wohnorte}
      staetten={staetten}
      initialKind={initialKind}
      hasNext={Boolean(following)}
      focusField={editor?.focusField}
      onUnsavedChange={setEditorUnsaved}
      onSaved={(kind, nextField) => {
        if (nextField && following) {
          const sameKind = kind === (following.entry?.kind ?? initialKind);
          const focusField = !sameKind && nextField.startsWith("payload.") ? "titel" : nextField;
          setEditor({ ...editorOf(following), focusField });
        } else {
          setEditor(null);
          if (!isNachweisFilter(filter) && !matchesFilter({ kind, herkunft: "nutzer" }, filter)) {
            router.push(`/app/belege?jahr=${jahr}`);
          }
        }
        router.refresh();
      }}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title="Belege"
        subtitle={`${plural(entries.length, "Eintrag", "Einträge")} für ${jahr}${
          looseDocuments.length ? ` · ${plural(looseDocuments.length, "Datei", "Dateien")} ohne Eintrag` : ""
        }`}
      >
        <div className="flex flex-wrap gap-2">
          {certificates ? <ElsterImport jahr={jahr} certificates={certificates} locked={locked} /> : null}
          <Button variant="accent" size="lg" disabled={locked} onClick={() => open({})}>
            <Plus aria-hidden="true" />
            Eintrag erfassen
          </Button>
        </div>
      </ScreenHeader>
      {notice}
      {!locked && <DocumentUpload documents={documents} onOpen={(documentId) => open({ documentId })} />}
      <div className="flex flex-col gap-3">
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Nach Nachweis filtern" className="flex flex-wrap items-center gap-1.5">
            {Object.entries(nachweisFilters).map(([value, label]) => {
              const active = filter === value;
              const count = nachweisCounts[value as keyof typeof nachweisCounts];
              if (!active && count === 0) return null;
              return (
                <Link
                  key={value}
                  href={filterHref(active ? "alle" : (value as BelegFilter))}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm font-medium",
                    active
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-accent/30 text-accent hover:bg-accent-subtle",
                  )}
                >
                  {label} ({count})
                </Link>
              );
            })}
          </nav>
          <div className="relative w-full sm:w-72">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Belege durchsuchen"
              placeholder="Titel, Eintragsart oder Dateiname"
              type="search"
              className="h-9 bg-card pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">
            {entries.length === 0 && looseDocuments.length === 0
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
              {rows.map(({ entry, document }) =>
                document ? (
                  <TableRow key={document.id} className="relative bg-accent-subtle/40 hover:bg-accent-subtle/70">
                    <TableCell className="py-3 pl-4 whitespace-normal">
                      <div className="flex items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-card text-accent">
                          {document.mime === "application/pdf" ? (
                            <FileText aria-hidden="true" className="size-4" />
                          ) : (
                            <ImageIcon aria-hidden="true" className="size-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            aria-label={`${document.filename} ansehen${locked ? "" : " und zuordnen"}`}
                            onClick={() => open({ documentId: document.id })}
                            className="text-left font-mono text-sm font-medium wrap-anywhere outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                          >
                            {document.filename}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Badge className="bg-accent text-accent-foreground">Noch ohne Eintrag</Badge>
                            <span className="text-xs text-muted-foreground">
                              {documentMeta(document)} · {klasseLabel(document.klasse)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                      {uploadDateFormat.format(new Date(document.createdAt))}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground">
                        <Upload aria-hidden="true" className="size-3.5 shrink-0" />
                        Hochgeladen
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">–</TableCell>
                    <TableCell className="pr-3">
                      <div className="relative z-10 flex justify-end">
                        <Button asChild variant="ghost" size="icon">
                          <a
                            href={documentContentHref(document.id)}
                            download
                            aria-label={`${document.filename} herunterladen`}
                          >
                            <Download aria-hidden="true" />
                          </a>
                        </Button>
                        <Button
                          aria-label={`${document.filename} löschen`}
                          variant="ghost"
                          size="icon"
                          disabled={locked || deleting}
                          onClick={() => deleteDocument(document)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow
                    key={entry.id}
                    id={`entry-${entry.id}`}
                    className="relative scroll-mt-24 target:bg-accent-subtle/40"
                  >
                    <TableCell className="py-3 pl-4 whitespace-normal">
                      <button
                        type="button"
                        aria-label={`${entry.titel} ${locked ? "ansehen" : "bearbeiten"}`}
                        disabled={deleting}
                        onClick={() => open({ entry })}
                        className="block text-left font-semibold break-words outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                      >
                        {entry.titel}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Badge variant="outline" className="h-auto whitespace-normal">
                          {ENTRY_LABELS[entry.kind]}
                        </Badge>
                        {entry.documentId ? (
                          <Badge
                            asChild
                            variant="secondary"
                            className="relative z-10 h-auto max-w-full font-mono whitespace-normal"
                          >
                            <a href={documentContentHref(entry.documentId)} download className="wrap-anywhere">
                              <FileText aria-hidden="true" />
                              {documentsById.get(entry.documentId)?.filename ?? "Belegdatei"}
                              <span className="sr-only"> herunterladen</span>
                            </a>
                          </Badge>
                        ) : lacksDocument(entry) ? (
                          <Badge className="border-dashed border-warning bg-warning-subtle text-warning">
                            <CircleAlert aria-hidden="true" />
                            Belegdatei fehlt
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
                      <div className="relative z-10 flex justify-end">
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
                ),
              )}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog
        open={editor !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen && confirmEntryClose(editorUnsaved)) setEditor(null);
        }}
      >
        <DialogContent
          className="h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-7xl gap-0"
          onCloseAutoFocus={(event) => {
            if (!editorTrigger.current?.isConnected) return;
            event.preventDefault();
            editorTrigger.current.focus();
          }}
        >
          <DialogHeader className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5 border-b py-2 pr-14 pl-3 sm:gap-y-3 sm:py-3.5 sm:pl-5">
            {nav ? (
              <div
                role="group"
                aria-label="Beleg wechseln"
                title={editorUnsaved ? "Erst speichern oder verwerfen" : undefined}
                className="inline-flex items-center rounded-lg border"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Vorheriger Beleg"
                  disabled={!nav.prev || editorUnsaved}
                  onClick={nav.prev}
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <span className="px-1 font-mono text-sm font-semibold tabular-nums">Beleg {nav.position}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Nächster Beleg"
                  disabled={!nav.next || editorUnsaved}
                  onClick={nav.next}
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            ) : null}
            <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-3 gap-y-1.5">
              <DialogTitle
                className={cn(
                  "leading-tight font-bold tracking-tight wrap-anywhere sm:text-lg",
                  !editor?.entry && editorDocument && "font-mono",
                )}
              >
                {editor?.entry?.titel ??
                  editorDocument?.filename ??
                  (editor?.documentId ? "Belegdatei" : "Eintrag erfassen")}
              </DialogTitle>
              <DialogDescription asChild>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={HEADER_CHIP}>
                    {editor?.entry
                      ? ENTRY_LABELS[editor.entry.kind]
                      : editor?.documentId
                        ? "Noch ohne Eintrag"
                        : "Neuer Eintrag"}
                  </span>
                  <span className={HEADER_CHIP}>{jahr}</span>
                  {locked && <span className={HEADER_CHIP}>Schreibgeschützt</span>}
                  {editor?.entry ? (
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-accent-subtle px-3 text-xs font-bold text-accent-subtle-foreground">
                      <HerkunftMark herkunft={editor.entry.herkunft} className="text-xs text-inherit" />
                      <span className="font-medium">· {viaLabel(editor.entry.via)}</span>
                    </span>
                  ) : editorDocument ? (
                    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-accent-subtle px-3 py-1 text-xs font-bold text-accent-subtle-foreground">
                      <Upload aria-hidden="true" className="size-3.5" />
                      Hochgeladen
                      <span className="font-medium">
                        · {viaLabel(editorDocument.via)} · {klasseLabel(editorDocument.klasse)}
                      </span>
                    </span>
                  ) : null}
                </div>
              </DialogDescription>
            </div>
          </DialogHeader>
          {editor === null ? null : locked && editor.documentId ? (
            <DocumentPreview documentId={editor.documentId} document={editorDocument} />
          ) : editor.entry || !editor.documentId ? (
            entryForm(editor.entry, editor.documentId)
          ) : (
            <Tabs defaultValue="anlegen" className="min-h-0 flex-1 gap-0">
              <TabsList variant="line" className="h-11 w-full justify-start border-b px-4">
                <TabsTrigger value="anlegen" className="flex-none px-3">
                  <span className="sm:hidden">Neu anlegen</span>
                  <span className="hidden sm:inline">Neuen Eintrag anlegen</span>
                </TabsTrigger>
                <TabsTrigger value="zuordnen" className="flex-none px-3">
                  <span className="sm:hidden">Zuordnen</span>
                  <span className="hidden sm:inline">Bestehendem Eintrag zuordnen</span>
                </TabsTrigger>
              </TabsList>
              <TabsContent forceMount value="anlegen" className="flex min-h-0 flex-col data-[state=inactive]:hidden">
                {entryForm(undefined, editor.documentId)}
              </TabsContent>
              <TabsContent
                value="zuordnen"
                className="grid min-h-0 grid-cols-1 overflow-y-auto max-lg:[container-type:size] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:overflow-hidden"
              >
                <div className="flex flex-col border-b lg:border-r lg:border-b-0">
                  <DocumentPreview documentId={editor.documentId} document={editorDocument} />
                </div>
                <AssignList
                  entries={entries}
                  documents={documents}
                  onPick={(entry) => {
                    if (editorUnsaved && !window.confirm("Den angefangenen neuen Eintrag verwerfen?")) return;
                    setEditor({ entry, documentId: editor.documentId });
                  }}
                />
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
