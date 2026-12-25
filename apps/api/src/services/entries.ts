import { isDeepStrictEqual } from "node:util";
import { EntrySchema, type Entry } from "@tax-tracker/shared/contracts/entry";
import { aktuelleAdresse } from "@tax-tracker/shared/steuer/kalender";
import { entries } from "@tax-tracker/shared/db/schema";
import { database } from "../db";
import { readProfile } from "./profile";
import {
  assertArbeitsmittelYearsWritable,
  assertTaxYearWritable,
  ConflictError,
  findTaxYear,
  insertTaxYear,
  readYearEntries,
  requireTaxYear,
  serializeEntry,
  TaxYearError,
} from "./tax-years";

function assertDocumentOwner(db: Pick<typeof database, "query">, userId: string, documentId?: string): void {
  if (documentId === undefined) return;
  const document = db.query.documents
    .findFirst({
      columns: { userId: true },
      where: (row, { eq }) => eq(row.id, documentId),
    })
    .sync();
  if (!document) throw new TaxYearError(404, "Der verknüpfte Beleg wurde nicht gefunden.");
  if (document.userId !== userId) throw new TaxYearError(403, "Dieser Beleg gehört zu einem anderen Konto.");
}

export function requireEntry(db: Pick<typeof database, "query">, yearId: string, id: string) {
  const entry = db.query.entries
    .findFirst({
      where: (row, { and, eq }) => and(eq(row.taxYearId, yearId), eq(row.id, id)),
    })
    .sync();
  if (!entry) throw new TaxYearError(404, "Der Eintrag wurde nicht gefunden.");
  return entry;
}

function entryContent(entry: Entry) {
  const { kind, titel, payload, herkunft, via } = entry;
  return { kind, titel, datum: entry.datum ?? null, payload, herkunft, via, documentId: entry.documentId ?? null };
}

export function listEntries(userId: string, jahr: number, filter?: { kind?: string }) {
  const kind = filter?.kind;
  const validated = EntrySchema.options.find((schema) => schema.shape.kind.value === kind)?.shape.kind.value;
  if (kind !== undefined && !validated) throw new TaxYearError(422, "Unbekannte Eintragsart.");
  return database.transaction((tx) => {
    const year = requireTaxYear(tx, userId, jahr);
    return readYearEntries(tx, year, validated).entries;
  });
}

export function parseEntry(input: unknown): Entry {
  const result = EntrySchema.safeParse(input);
  if (!result.success) throw new TaxYearError(422, "Ungültige Angaben für den Eintrag.");
  return result.data;
}

function bindResidence(entry: Entry, snapshot: ReturnType<typeof readProfile>, previous?: Entry) {
  if (entry.kind !== "n.wege" || entry.payload.wohnort_id) return;
  const id =
    previous?.kind === "n.wege" ? previous.payload.wohnort_id : aktuelleAdresse(snapshot.profile?.adressen ?? [])?.id;
  if (id) entry.payload.wohnort_id = id;
}

export function createEntry(userId: string, jahr: number, input: unknown) {
  const entry = parseEntry(input);
  if (entry.herkunft === "edaten") entry.herkunft = "nutzer";
  return database.transaction(
    (tx) => {
      const year = findTaxYear(tx, userId, jahr) ?? insertTaxYear(tx, userId, jahr);
      assertTaxYearWritable(tx, year.id);
      assertDocumentOwner(tx, userId, entry.documentId);
      const snapshot = entry.kind === "n.wege" ? readProfile(tx, userId) : null;
      const { idempotencyKey } = entry;
      if (idempotencyKey !== undefined) {
        const existing = tx.query.entries
          .findFirst({
            where: (row, { and, eq }) => and(eq(row.taxYearId, year.id), eq(row.idempotencyKey, idempotencyKey)),
          })
          .sync();
        if (existing) {
          const normalized = serializeEntry(existing);
          if (snapshot) {
            bindResidence(normalized, snapshot, normalized);
            bindResidence(entry, snapshot, normalized);
          }
          if (!isDeepStrictEqual(entryContent(normalized), entryContent(entry))) {
            throw new ConflictError("Dieser Idempotenzschlüssel wurde bereits für andere Angaben verwendet.");
          }
          return normalized;
        }
      }
      if (snapshot) bindResidence(entry, snapshot);
      const content = entryContent(entry);
      assertArbeitsmittelYearsWritable(tx, year, [], [entry]);
      return serializeEntry(
        tx
          .insert(entries)
          .values({ ...content, taxYearId: year.id, idempotencyKey: entry.idempotencyKey })
          .returning()
          .get(),
      );
    },
    { behavior: "immediate" },
  );
}

export function nextUpdatedAt(previous: Date): Date {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

export const entryTextFields = new Set(["arbeitgeber_label", "institut_label", "quelle_label", "asset", "plattform"]);
export const REDACTED = "[geschwärzt]";

export function assertNotRedacted({ titel, payload }: Entry): void {
  const texts = Object.entries(payload).flatMap(([key, value]) => (entryTextFields.has(key) ? [String(value)] : []));
  if ([titel, ...texts].some((text) => text.includes(REDACTED))) {
    throw new TaxYearError(422, `Ersetze „${REDACTED}“ durch die vollständige Bezeichnung.`);
  }
}

function assertVersion(updatedAt: Date, expected?: string) {
  if (expected !== undefined && updatedAt.toISOString() !== expected) {
    throw new ConflictError("Der Eintrag wurde zwischenzeitlich geändert. Lies ihn mit list_entries erneut ein.");
  }
}

export function updateEntry(
  userId: string,
  jahr: number,
  id: string,
  input: unknown,
  options?: { expectedUpdatedAt?: string; preserveDocumentId?: boolean; redactText?: (text: string) => string },
) {
  const entry = parseEntry(input);
  return database.transaction(
    (tx) => {
      const year = requireTaxYear(tx, userId, jahr);
      const existing = requireEntry(tx, year.id, id);
      assertTaxYearWritable(tx, year.id);
      assertVersion(existing.updatedAt, options?.expectedUpdatedAt);
      const resolvedDocumentId = options?.preserveDocumentId ? (existing.documentId ?? undefined) : entry.documentId;
      assertDocumentOwner(tx, userId, resolvedDocumentId);
      const redact = options?.redactText;
      if (
        entry.idempotencyKey !== undefined &&
        entry.idempotencyKey !== existing.idempotencyKey &&
        (!existing.idempotencyKey || entry.idempotencyKey !== redact?.(existing.idempotencyKey))
      ) {
        throw new ConflictError("Der Idempotenzschlüssel eines Eintrags kann nicht geändert werden.");
      }
      const previous = serializeEntry(existing);
      // INVARIANT: only values taken over from ELSTER unchanged keep the edaten origin.
      if (entry.herkunft === "edaten") {
        const unchanged =
          previous.herkunft === "edaten" &&
          previous.kind === entry.kind &&
          isDeepStrictEqual(previous.payload, entry.payload);
        if (!unchanged) entry.herkunft = "nutzer";
      }
      if (redact) {
        if (entry.titel === redact(previous.titel)) entry.titel = previous.titel;
        if (entry.kind === previous.kind) {
          for (const [key, value] of Object.entries(previous.payload)) {
            if (
              entryTextFields.has(key) &&
              typeof value === "string" &&
              Reflect.get(entry.payload, key) === redact(value)
            )
              Object.assign(entry.payload, { [key]: value });
          }
        }
        assertNotRedacted(entry);
      }
      if (entry.kind === "n.wege") bindResidence(entry, readProfile(tx, userId), previous);
      const content = entryContent({ ...entry, documentId: resolvedDocumentId });
      assertArbeitsmittelYearsWritable(tx, year, [previous], [entry]);
      const updatedAt = nextUpdatedAt(existing.updatedAt);
      database.$client.run(
        "update entries set kind = ?, titel = ?, datum = ?, payload = ?, herkunft = ?, via = ?, document_id = ?, edaten_id = ?, updated_at = ? where id = ?",
        [
          content.kind,
          content.titel,
          content.datum,
          JSON.stringify(content.payload),
          content.herkunft,
          content.via,
          content.documentId,
          content.kind === existing.kind ? existing.edatenId : null,
          updatedAt.getTime(),
          existing.id,
        ],
      );
      return serializeEntry({ ...existing, ...content, updatedAt });
    },
    { behavior: "immediate" },
  );
}

export function deleteEntry(userId: string, jahr: number, id: string, expectedUpdatedAt?: string): void {
  database.transaction(
    (tx) => {
      const year = requireTaxYear(tx, userId, jahr);
      const entry = requireEntry(tx, year.id, id);
      assertTaxYearWritable(tx, year.id);
      assertVersion(entry.updatedAt, expectedUpdatedAt);
      assertArbeitsmittelYearsWritable(tx, year, [serializeEntry(entry)]);
      database.$client.run("delete from entries where id = ?", [entry.id]);
    },
    { behavior: "immediate" },
  );
}
