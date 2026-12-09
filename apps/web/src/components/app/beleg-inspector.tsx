"use client";

import type { Entry } from "@tax-tracker/shared/contracts/entry";
import { cn } from "cn";
import { Download, ExternalLink, Lock, RotateCw, Unlink, ZoomIn, ZoomOut } from "lucide-react";
import { type ReactNode, useDeferredValue, useState } from "react";
import {
  type DocumentItem,
  DocumentUpload,
  documentContentHref,
  documentMeta,
  isLoose,
  klasseLabel,
} from "@/components/app/document-upload";
import { ENTRY_LABELS } from "@/components/app/entry-fields";
import { Amount } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

type AssignableEntry = Entry & { id: string; amountCent: number | null };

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
    <div className="flex min-h-0 flex-1 flex-col bg-muted/50">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b bg-card px-4 py-2">
        <span className="min-w-0 font-mono text-sm font-medium wrap-anywhere">{filename}</span>
        {document ? (
          <>
            <Badge variant={document.klasse === "B" ? "default" : "outline"}>{klasseLabel(document.klasse)}</Badge>
            <span className="text-xs text-muted-foreground">{documentMeta(document)}</span>
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5">
          {image ? (
            <>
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
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Um 90° drehen"
                onClick={() => setRotation((rotation + 90) % 360)}
              >
                <RotateCw aria-hidden="true" />
              </Button>
            </>
          ) : null}
          <Button asChild variant="ghost" size="icon">
            <a
              href={documentContentHref(documentId, true)}
              target="_blank"
              rel="noopener"
              aria-label="In neuem Tab öffnen"
            >
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
          <Button asChild variant="ghost" size="icon">
            <a href={documentContentHref(documentId)} download aria-label={`${filename} herunterladen`}>
              <Download aria-hidden="true" />
            </a>
          </Button>
          {children}
        </div>
      </div>
      <div className="flex min-h-[60vh] flex-1 overflow-auto p-4 lg:min-h-0">
        {image ? (
          <img
            src={documentContentHref(documentId, true)}
            alt={`Vorschau von ${filename}`}
            onLoad={(event) => setFitWidth(event.currentTarget.clientWidth)}
            style={{
              transform: `rotate(${rotation}deg)`,
              width: zoom === 1 || fitWidth === undefined ? undefined : fitWidth * zoom,
            }}
            className={cn("m-auto rounded-sm shadow-sm", zoom === 1 ? "max-h-[70vh] max-w-full" : "max-w-none")}
          />
        ) : (
          // oxlint-disable-next-line react/iframe-missing-sandbox -- WHY: Chromium blocks its PDF viewer in sandboxed frames.
          <iframe
            title={`Vorschau von ${filename}`}
            src={documentContentHref(documentId, true)}
            className="h-[70vh] w-full self-stretch rounded-md border bg-card lg:h-auto"
          />
        )}
      </div>
      <p className="flex items-center gap-2 border-t bg-card px-4 py-2 text-xs text-muted-foreground">
        <Lock aria-hidden="true" className="size-3.5 shrink-0" />
        Vorschau nur im Browser · Dateiinhalte gehen nie an MCP
      </p>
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
  onChange: (id: string | undefined) => void;
}) {
  if (documentId) {
    return (
      <DocumentPreview
        key={documentId}
        documentId={documentId}
        document={documents?.find(({ id }) => id === documentId)}
      >
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>
          <Unlink aria-hidden="true" />
          Trennen
        </Button>
      </DocumentPreview>
    );
  }
  const loose = documents?.filter(isLoose) ?? [];
  return (
    <div className="flex flex-1 flex-col gap-4 bg-muted/50 p-4 sm:p-5">
      <div>
        <h3 className={cn("font-semibold", needed && "text-warning")}>
          {needed ? "Belegdatei fehlt" : "Belegdatei anhängen (optional)"}
        </h3>
        <p className="text-sm text-muted-foreground">
          {needed
            ? "Herkunft „Vom Beleg“ braucht die Datei für spätere Rückfragen des Finanzamts."
            : "Ein Nachweis hilft, wenn das Finanzamt nachfragt."}
        </p>
      </div>
      <DocumentUpload autoOpen onOpen={onChange} />
      {loose.length ? (
        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-semibold text-muted-foreground">Hochgeladene Dateien ohne Eintrag</h4>
          <ul className="flex flex-col gap-1.5">
            {loose.map((document) => (
              <li key={document.id}>
                <button
                  type="button"
                  onClick={() => onChange(document.id)}
                  className="flex w-full items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left hover:border-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-sm font-medium wrap-anywhere">{document.filename}</span>
                    <span className="block text-xs text-muted-foreground">
                      {documentMeta(document)} · {klasseLabel(document.klasse)}
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-accent">Anhängen</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function AssignList({
  entries,
  documents,
  onPick,
}: {
  entries: readonly AssignableEntry[];
  documents: readonly DocumentItem[] | null;
  onPick: (entry: AssignableEntry) => void;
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
        Der Eintrag öffnet sich mit dieser Datei. Gespeichert wird erst, wenn du speicherst.
      </p>
    </div>
  );
}
