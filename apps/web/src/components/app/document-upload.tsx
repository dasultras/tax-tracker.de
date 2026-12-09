"use client";

import {
  DOCUMENT_MAX_BYTES,
  DOCUMENT_MIME_TYPES,
  DocumentKlasseSchema,
  type DocumentKlasse,
  type DocumentList,
  type DocumentUploadResponse,
} from "@tax-tracker/shared/contracts/document";
import { cn } from "cn";
import { Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useId, useRef, useState, useTransition } from "react";
import { SELECT_CLASS } from "@/components/app/entry-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getBrowserApi } from "@/lib/api-client";

export type DocumentItem = DocumentList["documents"][number];

const mimeLabels = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
};
const numberFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

export function documentContentHref(id: string, inline = false): string {
  return `/api/v1/documents/${encodeURIComponent(id)}/content${inline ? "?inline=1" : ""}`;
}

export function klasseLabel(klasse: DocumentKlasse): string {
  return klasse === "B" ? "Vertraulich (B)" : "Beleg (C)";
}

export function documentMeta({ mime, size }: Pick<DocumentItem, "mime" | "size">): string {
  const kib = size / 1024;
  return `${mimeLabels[mime]} · ${kib < 1024 ? `${numberFormat.format(kib)} KiB` : `${numberFormat.format(kib / 1024)} MiB`}`;
}

export function isLoose(document: DocumentItem): boolean {
  return document.linkedEntries.length === 0 && !document.linkedSubmission;
}

export function DocumentUpload({
  onOpen,
  autoOpen = false,
  documents,
}: {
  onOpen: (id: string) => void;
  autoOpen?: boolean;
  documents?: readonly DocumentItem[] | null;
}) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [klasse, setKlasse] = useState<DocumentKlasse>("C");
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<DocumentUploadResponse | null>(null);
  const [error, setError] = useState("");
  const [uploading, startUpload] = useTransition();

  function upload(file: File | undefined) {
    setError("");
    setResult(null);
    if (!file || file.size === 0 || file.size > DOCUMENT_MAX_BYTES) {
      setError("Wähle eine Datei mit Inhalt und höchstens 25 MiB.");
      return;
    }
    startUpload(async () => {
      const response = await getBrowserApi().api.v1.documents.post({ file, klasse });
      if (input.current) input.current.value = "";
      if (response.error || !response.data) {
        const details = response.error?.value;
        setError(
          details && typeof details === "object" && "message" in details && typeof details.message === "string"
            ? details.message
            : "Die Datei konnte nicht hochgeladen werden. Versuch es erneut.",
        );
        return;
      }
      if (autoOpen) onOpen(response.data.document.id);
      else setResult(response.data);
      router.refresh();
    });
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!uploading) upload(event.dataTransfer.files[0]);
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-lg border border-dashed bg-card p-3 sm:px-4",
          dragging && "border-accent bg-accent-subtle",
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-subtle text-accent">
          <Upload aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-48 flex-1">
          <h2 id={`${id}-heading`} className="text-sm font-semibold">
            {uploading ? "Wird hochgeladen …" : "Belegdatei ablegen oder auswählen"}
          </h2>
          <p className="text-xs text-muted-foreground">PDF, PNG, JPEG oder WebP · bis 25 MiB</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Datenklasse
          <select
            className={cn(SELECT_CLASS, "w-auto")}
            value={klasse}
            disabled={uploading}
            onChange={(event) => setKlasse(DocumentKlasseSchema.parse(event.target.value))}
          >
            <option value="C">Beleg (C)</option>
            <option value="B">Vertraulich: LStB &amp; Bescheid (B)</option>
          </select>
        </label>
        <input
          ref={input}
          type="file"
          hidden
          accept={DOCUMENT_MIME_TYPES.join(",")}
          onChange={(event) => upload(event.target.files?.[0])}
        />
        <Button type="button" variant="outline" disabled={uploading} onClick={() => input.current?.click()}>
          Datei auswählen
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {result ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-accent-subtle px-3 py-2 text-sm text-accent-subtle-foreground"
        >
          <p className="min-w-0 flex-1 wrap-anywhere">
            {result.duplicate ? "Diese Datei ist bereits als " : null}
            <span className="font-mono font-medium">{result.document.filename}</span>
            {result.duplicate ? " gespeichert." : " hochgeladen."}
          </p>
          {result.linkedEntries.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {result.linkedEntries.map(({ id: entryId, jahr, titel }) => (
                <li key={entryId} className="min-w-0">
                  <Badge asChild variant="outline" className="h-auto max-w-full whitespace-normal">
                    <Link href={`/app/belege?jahr=${jahr}#entry-${entryId}`} className="wrap-anywhere">
                      {titel} · {jahr}
                    </Link>
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            documents?.some((document) => document.id === result.document.id && isLoose(document)) && (
              <Button type="button" variant="accent" size="sm" onClick={() => onOpen(result.document.id)}>
                Ansehen &amp; zuordnen →
              </Button>
            )
          )}
        </div>
      ) : null}
    </section>
  );
}
