"use client";

import { cn } from "cn";
import { ChevronDown, Download, ExternalLink, FileText, Lock, RotateCw, Unlink, ZoomIn, ZoomOut } from "lucide-react";
import { type ReactNode, useDeferredValue, useId, useState } from "react";
import {
  type DocumentItem,
  DocumentUpload,
  documentContentHref,
  documentMeta,
  isLoose,
  klasseLabel,
} from "@/components/app/document-upload";
import { ENTRY_LABELS } from "@/components/app/entry-fields";
import type { EntryRow } from "@/components/app/tax-year-data";
import { Amount } from "@/components/data-marks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

const PAPER = "bg-card shadow-[0_2px_12px_rgb(34_11_30/0.16)]";

export function DocumentPreview({
  documentId,
  document,
  children,
}: {
  documentId: string;
  document?: DocumentItem;
  children?: ReactNode;
}) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fitWidth, setFitWidth] = useState<number>();
  const filename = document?.filename ?? "Belegdatei";
  const image = document !== undefined && document.mime !== "application/pdf";
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-border/70">
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3.5 py-2.5">
        <FileText aria-hidden="true" className="size-4 shrink-0 text-accent" />
        <span className="min-w-0 font-mono text-sm font-medium wrap-anywhere">{filename}</span>
        {document ? (
          <>
            <span
              className={cn(
                "inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11px] font-bold whitespace-nowrap",
                document.klasse === "B"
                  ? "bg-accent-subtle text-accent-subtle-foreground"
                  : "border bg-muted/40 text-muted-foreground",
              )}
            >
              {document.klasse === "B" ? <Lock aria-hidden="true" className="size-3" /> : null}
              {klasseLabel(document.klasse)}
            </span>
            <span className="text-xs text-muted-foreground">{documentMeta(document)}</span>
          </>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {image ? (
            <div className="inline-flex items-center rounded-lg border">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Verkleinern"
                disabled={zoom <= 0.5}
                onClick={() => setZoom(zoom - 0.25)}
              >
                <ZoomOut aria-hidden="true" />
              </Button>
              <span className="w-10 text-center font-mono text-xs tabular-nums">{zoom * 100} %</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Vergrößern"
                disabled={zoom >= 3}
                onClick={() => setZoom(zoom + 0.25)}
              >
                <ZoomIn aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {image ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Um 90° drehen"
              onClick={() => setRotation((rotation + 90) % 360)}
            >
              <RotateCw aria-hidden="true" />
            </Button>
          ) : null}
          <Button asChild variant="outline" size="icon">
            <a
              href={documentContentHref(documentId, true)}
              target="_blank"
              rel="noopener"
              aria-label="In neuem Tab öffnen"
            >
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
          <Button asChild variant="outline" size="icon">
            <a href={documentContentHref(documentId)} download aria-label={`${filename} herunterladen`}>
              <Download aria-hidden="true" />
            </a>
          </Button>
          {children}
        </div>
      </div>
      <div className="flex min-h-[60vh] flex-1 overflow-auto p-6 lg:min-h-0">
        {image ? (
          <img
            src={documentContentHref(documentId, true)}
            alt={`Vorschau von ${filename}`}
            onLoad={(event) => setFitWidth(event.currentTarget.clientWidth)}
            style={{
              transform: `rotate(${rotation}deg)`,
              width: zoom === 1 || fitWidth === undefined ? undefined : fitWidth * zoom,
            }}
            className={cn("m-auto", PAPER, zoom === 1 ? "max-h-[70vh] max-w-full" : "max-w-none")}
          />
        ) : (
          // oxlint-disable-next-line react/iframe-missing-sandbox -- WHY: Chromium blocks its PDF viewer in sandboxed frames.
          <iframe
            title={`Vorschau von ${filename}`}
            src={documentContentHref(documentId, true)}
            className={cn("h-[70vh] w-full self-stretch lg:h-auto", PAPER)}
          />
        )}
      </div>
    </div>
  );
}

export function DocumentPane({
  documentId,
  documents,
  needed,
  onChange,
}: {
  documentId?: string;
  documents: readonly DocumentItem[] | null;
  needed: boolean;
  onChange?: (id: string | undefined) => void;
}) {
  const headingId = useId();
  if (documentId) {
    return (
      <DocumentPreview
        key={documentId}
        documentId={documentId}
        document={documents?.find(({ id }) => id === documentId)}
      >
        {onChange && (
          <Button type="button" variant="outline" onClick={() => onChange(undefined)}>
            <Unlink aria-hidden="true" />
            Trennen
          </Button>
        )}
      </DocumentPreview>
    );
  }
  if (!onChange) return <p className="p-5 text-muted-foreground">Keine Belegdatei verknüpft.</p>;
  const loose = documents?.filter(isLoose) ?? [];
  const linked = documents?.filter((file) => !isLoose(file) && !file.linkedSubmission) ?? [];
  const hasExistingFiles = loose.length > 0 || linked.length > 0;
  const fileList = (files: DocumentItem[]) => (
    <ul>
      {files.map((document) => (
        <li key={document.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2.5">
          <span className="min-w-0 flex-1 basis-48 font-mono text-sm wrap-anywhere">{document.filename}</span>
          <span className="text-xs text-muted-foreground">
            {documentMeta(document)} · {klasseLabel(document.klasse)}
          </span>
          <Button
            type="button"
            variant="outline"
            aria-label={`${document.filename} zuordnen`}
            className="border-accent text-accent hover:text-accent"
            onClick={() => onChange(document.id)}
          >
            Zuordnen
          </Button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-1 flex-col gap-4 bg-muted/40 p-5">
      <DocumentUpload
        autoOpen
        onOpen={onChange}
        hero={{
          title: needed ? "Belegdatei fehlt" : "Belegdatei anhängen",
          text: needed
            ? hasExistingFiles
              ? "Herkunft „Vom Beleg“ braucht eine Datei. Zieh sie hierher oder wähle unten eine aus."
              : "Herkunft „Vom Beleg“ braucht eine Datei. Zieh sie hierher oder lade sie hoch."
            : "Datei hierher ziehen oder auswählen.",
          warning: needed,
        }}
      />
      {loose.length ? (
        <section aria-labelledby={`${headingId}-loose`} className="rounded-xl border bg-card">
          <h3
            id={`${headingId}-loose`}
            className="px-3 pt-3 pb-2.5 text-[11px] font-bold tracking-[0.06em] text-muted-foreground uppercase"
          >
            Dateien ohne Eintrag · {loose.length}
          </h3>
          {fileList(loose)}
        </section>
      ) : null}
      {linked.length > 0 && (
        <details className="group rounded-xl border bg-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 text-sm font-semibold">
            Bereits verknüpfte Belege · {linked.length}
            <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
          </summary>
          {fileList(linked)}
        </details>
      )}
    </div>
  );
}

export function AssignList({
  entries,
  documents,
  onPick,
}: {
  entries: readonly EntryRow[];
  documents: readonly DocumentItem[] | null;
  onPick: (entry: EntryRow) => void;
}) {
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [query, setQuery] = useState("");
  const needle = useDeferredValue(query).trim().toLowerCase();
  const filenames = new Map(documents?.map(({ id, filename }) => [id, filename]));
  const rows = entries.filter(
    (entry) => (!onlyMissing || !entry.documentId) && entry.titel.toLowerCase().includes(needle),
  );
  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Einträge durchsuchen"
          placeholder="Eintrag suchen"
          className="h-9 min-w-40 flex-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={onlyMissing}
            onChange={(event) => setOnlyMissing(event.target.checked)}
          />
          Nur ohne Belegdatei
        </label>
      </div>
      {rows.length ? (
        <ul className="flex flex-col gap-1.5">
          {rows.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onPick(entry)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-lg border bg-card px-3 py-2 text-left hover:border-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="font-semibold break-words">{entry.titel}</span>
                <span className="text-right">
                  {entry.amountCent === null ? "–" : <Amount value={entry.amountCent / 100} />}
                </span>
                <span className="text-xs text-muted-foreground">
                  {ENTRY_LABELS[entry.kind]}
                  {entry.datum ? ` · ${formatDate(entry.datum)}` : ""}
                </span>
                <span className="text-right text-xs text-muted-foreground">
                  {entry.documentId ? `ersetzt ${filenames.get(entry.documentId) ?? "Belegdatei"}` : "ohne Datei"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Kein Eintrag passt zu deiner Auswahl.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Öffne einen Eintrag und bestätige die Zuordnung mit „Eintrag speichern“.
      </p>
    </div>
  );
}
