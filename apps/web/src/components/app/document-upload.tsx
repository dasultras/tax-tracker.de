"use client";

import {
  DOCUMENT_MAX_BYTES,
  DOCUMENT_MIME_TYPES,
  DocumentKlasseSchema,
  type DocumentList,
  type DocumentUploadResponse,
} from "@tax-tracker/shared/contracts/document";
import { Download, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { toast } from "sonner";
import { SELECT_CLASS } from "@/components/app/entry-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getBrowserApi } from "@/lib/api-client";

const mimeLabels = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
};
const numberFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const uploadDateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Berlin",
});

export function documentDownloadHref(id: string): string {
  return `/api/v1/documents/${encodeURIComponent(id)}/content`;
}

function LinkedEntries({ entries }: { entries: DocumentUploadResponse["linkedEntries"] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {entries.map(({ id, jahr, titel }) => (
        <li key={id} className="min-w-0">
          <Badge asChild variant="outline" className="h-auto max-w-full whitespace-normal">
            <Link href={`/app/belege?jahr=${jahr}#entry-${id}`} className="wrap-anywhere">
              {titel} · {jahr}
            </Link>
          </Badge>
        </li>
      ))}
    </ul>
  );
}

export function DocumentUpload({ documents }: { documents: DocumentList["documents"] | null }) {
  const router = useRouter();
  const [result, setResult] = useState<DocumentUploadResponse | null>(null);
  const [error, setError] = useState("");
  const [uploading, startUpload] = useTransition();
  const [deleting, startDelete] = useTransition();

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    const klasse = DocumentKlasseSchema.safeParse(data.get("klasse"));
    setError("");
    setResult(null);
    if (!(file instanceof File) || file.size === 0 || file.size > DOCUMENT_MAX_BYTES || !klasse.success) {
      setError("Wähle eine Datei mit Inhalt und höchstens 25 MiB.");
      return;
    }
    startUpload(async () => {
      const response = await getBrowserApi().api.v1.documents.post({ file, klasse: klasse.data });
      if (response.error || !response.data) {
        const details = response.error?.value;
        setError(
          details && typeof details === "object" && "message" in details && typeof details.message === "string"
            ? details.message
            : "Die Datei konnte nicht hochgeladen werden. Versuch es erneut.",
        );
        return;
      }
      setResult(response.data);
      form.reset();
      router.refresh();
    });
  }

  function remove({ id, filename }: DocumentList["documents"][number]) {
    if (!window.confirm(`„${filename}“ endgültig löschen?`)) return;
    startDelete(async () => {
      const { error: deleteError } = await getBrowserApi().api.v1.documents({ id }).delete();
      if (deleteError) {
        toast.error(
          deleteError.status === 409
            ? "Der Beleg ist noch verknüpft und kann nicht gelöscht werden."
            : "Löschen fehlgeschlagen.",
        );
      } else {
        if (result?.document.id === id) setResult(null);
        toast.success("Belegdatei gelöscht.");
      }
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="document-heading" className="rounded-lg border bg-card">
      <div className="space-y-4 p-4 sm:p-5">
        <h2 id="document-heading" className="font-semibold">
          Belegdateien
        </h2>
        <form onSubmit={upload}>
          <fieldset disabled={uploading} className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="document-file">Datei</FieldLabel>
              <Input
                id="document-file"
                name="file"
                type="file"
                className="h-9"
                accept={DOCUMENT_MIME_TYPES.join(",")}
                aria-describedby="document-formats"
                required
              />
              <FieldDescription id="document-formats">PDF, PNG, JPEG oder WebP · bis 25 MiB</FieldDescription>
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="document-class">Datenklasse</FieldLabel>
              <select id="document-class" name="klasse" defaultValue="C" className={SELECT_CLASS}>
                <option value="C">Beleg (C)</option>
                <option value="B">Vertraulich: LStB &amp; Bescheid (B)</option>
              </select>
            </Field>
            <Button type="submit" size="lg" variant="outline" className="justify-self-start sm:mt-[1.625rem]">
              <Upload aria-hidden="true" />
              {uploading ? "Wird hochgeladen …" : "Datei hochladen"}
            </Button>
          </fieldset>
        </form>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {result ? (
          <div
            role="status"
            className="space-y-2 rounded-lg bg-accent-subtle p-3 text-sm text-accent-subtle-foreground"
          >
            {result.duplicate ? (
              <>
                <p>Diese Datei ist bereits als „{result.document.filename}“ gespeichert.</p>
                {result.linkedEntries.length ? <LinkedEntries entries={result.linkedEntries} /> : null}
              </>
            ) : (
              <p>Datei hochgeladen. Du kannst sie jetzt in einem Eintrag auswählen.</p>
            )}
          </div>
        ) : null}
      </div>
      {documents?.length ? (
        <ul className="divide-y border-t">
          {documents.map((document) => {
            const { id, filename, mime, size, klasse, createdAt, linkedEntries, linkedSubmission } = document;
            const linked = linkedEntries.length > 0 || linkedSubmission;
            return (
              <li
                key={id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5"
              >
                <div className="min-w-0 space-y-1.5">
                  <p className="font-mono text-sm font-medium wrap-anywhere">{filename}</p>
                  <p className="text-xs text-muted-foreground">
                    {mimeLabels[mime]} · {numberFormat.format(size / 1024)} KiB ·{" "}
                    {klasse === "B" ? "Vertraulich (B)" : "Beleg (C)"} · {uploadDateFormat.format(new Date(createdAt))}
                  </p>
                  {linkedEntries.length ? <LinkedEntries entries={linkedEntries} /> : null}
                  {linked ? (
                    <p id={`document-link-${id}`} className="text-xs text-muted-foreground">
                      {linkedSubmission
                        ? "Mit einem Übermittlungsprotokoll verknüpft."
                        : "Löse die Verknüpfung im Eintrag, um die Datei zu löschen."}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-1">
                  <Button asChild size="icon-lg" variant="ghost">
                    <a href={documentDownloadHref(id)} download aria-label={`${filename} herunterladen`}>
                      <Download aria-hidden="true" />
                    </a>
                  </Button>
                  <Button
                    size="icon-lg"
                    variant="ghost"
                    aria-label={`${filename} löschen`}
                    aria-describedby={linked ? `document-link-${id}` : undefined}
                    disabled={linked || deleting}
                    onClick={() => remove(document)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground sm:px-5">
          {documents
            ? "Lade eine Belegdatei hoch, um sie mit einem Eintrag zu verknüpfen."
            : "Belegdateien konnten nicht geladen werden."}
        </p>
      )}
    </section>
  );
}
