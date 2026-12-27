import {
  DOCUMENT_MAX_BYTES,
  DOCUMENT_MIME_TYPES,
  DocumentMetadataSchema,
  type DocumentKlasse,
  type DocumentUploadResponse,
} from "@tax-tracker/shared/contracts/document";
import { open, seal } from "@tax-tracker/shared/crypto";
import { defaultDocumentsPath } from "@tax-tracker/shared/db/paths";
import { documents } from "@tax-tracker/shared/db/schema";
import { type Environment, parseEnv } from "@tax-tracker/shared/env";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { database } from "../db";
import { logEvent } from "../logger";
import { TaxYearError } from "./tax-years";

type DocumentRow = typeof documents.$inferSelect;
export type DocumentStorage = {
  write: (key: string, bytes: Uint8Array) => Promise<number>;
  file: (key: string) => { bytes: () => Promise<Uint8Array> };
  delete: (key: string) => Promise<void>;
};

const env = parseEnv(process.env);
const signatures = {
  "application/pdf": Buffer.from("%PDF-"),
  "image/png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/jpeg": Buffer.from([0xff, 0xd8, 0xff]),
  "image/webp": Buffer.from("RIFF"),
} satisfies Record<(typeof DOCUMENT_MIME_TYPES)[number], Buffer>;

function metadata(row: DocumentRow) {
  return DocumentMetadataSchema.parse({ ...row, createdAt: row.createdAt.toISOString() });
}

function entryMetadata({ id, taxYearId, jahr, kind, titel, datum }: DocumentUploadResponse["linkedEntries"][number]) {
  return { id, taxYearId, jahr, kind, titel, datum };
}

function linkedEntries(userId: string, documentId?: string) {
  return database.$client
    .query<DocumentUploadResponse["linkedEntries"][number] & { documentId: string }, [string, string | null]>(
      `select e.document_id as documentId, e.id, e.tax_year_id as taxYearId, y.jahr, e.kind, e.titel, e.datum
       from entries e
       join tax_years y on y.id = e.tax_year_id
       join documents d on d.id = e.document_id
       where y.user_id = ?1 and d.user_id = ?1 and (?2 is null or d.id = ?2)
       order by y.jahr desc, e.datum desc, e.id`,
    )
    .all(userId, documentId ?? null);
}

function ownedDocument(userId: string, id: string): DocumentRow {
  const row = database.query.documents.findFirst({ where: (document, { eq }) => eq(document.id, id) }).sync();
  if (!row) throw new TaxYearError(404, "Beleg nicht gefunden.");
  if (row.userId !== userId) throw new TaxYearError(403, "Dieser Beleg gehört dir nicht.");
  return row;
}

export function sanitizeFilename(name: string, fallback = "Beleg"): string {
  return (
    name
      .replace(/[\\/\p{Cc}\p{Cf}]/gu, "")
      .trim()
      .slice(0, 180)
      .toWellFormed() || fallback
  );
}

export function listDocuments(userId: string) {
  const linksByDocument = Map.groupBy(linkedEntries(userId), ({ documentId }) => documentId);
  const submissionLinks = new Set(
    database.$client
      .query<{ id: string }, [string]>(
        `select distinct d.id from documents d
         join submissions s on s.protokoll_document_id = d.id where d.user_id = ?`,
      )
      .all(userId)
      .map(({ id }) => id),
  );
  return database.query.documents
    .findMany({
      where: (row, { eq }) => eq(row.userId, userId),
      orderBy: (row, { desc, asc }) => [desc(row.createdAt), asc(row.id)],
    })
    .sync()
    .map((row) => ({
      ...metadata(row),
      linkedEntries: linksByDocument.get(row.id)?.map(entryMetadata) ?? [],
      linkedSubmission: submissionLinks.has(row.id),
    }));
}

function filesystemStorage(root: string): DocumentStorage {
  const path = (key: string) => join(root, key);
  return {
    write: (key, bytes) => Bun.write(path(key), bytes),
    file: (key) => Bun.file(path(key)),
    // WHY: S3 DeleteObject succeeds for missing keys, both backends must behave alike
    delete: (key) => rm(path(key), { force: true }),
  };
}

export function documentStorage(config: Environment): DocumentStorage {
  if (config.DOCUMENT_STORAGE === "filesystem") return filesystemStorage(config.DOCUMENTS_PATH ?? defaultDocumentsPath);
  return new Bun.S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    bucket: config.S3_BUCKET,
    accessKeyId: config.S3_ACCESS_KEY_ID,
    secretAccessKey: config.S3_SECRET_ACCESS_KEY,
  });
}

export function createDocumentService(storage: DocumentStorage = documentStorage(env)) {
  function configuredStorage() {
    if (!env.DATA_KEY) throw new TaxYearError(503, "Der Belegspeicher ist noch nicht eingerichtet.");
    return { client: storage, key: env.DATA_KEY };
  }

  return {
    async uploadDocument(
      userId: string,
      file: File,
      klasse: DocumentKlasse,
      via = "web",
    ): Promise<DocumentUploadResponse> {
      if (file.size === 0 || file.size > DOCUMENT_MAX_BYTES) {
        throw new TaxYearError(422, "Wähle eine Datei mit Inhalt und höchstens 25 MiB.");
      }
      const mime = DOCUMENT_MIME_TYPES.find((type) => type === file.type);
      if (!mime) throw new TaxYearError(422, "Lade eine PDF-, PNG-, JPEG- oder WebP-Datei hoch.");

      const bytes = Buffer.from(await file.arrayBuffer());
      const signature = signatures[mime];
      if (
        !bytes.subarray(0, signature.length).equals(signature) ||
        (mime === "image/webp" && bytes.toString("latin1", 8, 12) !== "WEBP")
      ) {
        throw new TaxYearError(422, "Der Dateiinhalt passt nicht zum angegebenen Dateiformat.");
      }

      const sha256 = Bun.SHA256.hash(bytes, "hex");
      const findDuplicate = () =>
        database.transaction(
          (tx) => {
            if (klasse === "B") {
              database.$client.run(
                "update documents set klasse = 'B' where user_id = ? and sha256 = ? and klasse = 'C'",
                [userId, sha256],
              );
            }
            return tx.query.documents
              .findFirst({ where: (row, { and, eq }) => and(eq(row.userId, userId), eq(row.sha256, sha256)) })
              .sync();
          },
          { behavior: "immediate" },
        );
      const duplicateResponse = (row: DocumentRow) => ({
        duplicate: true,
        document: metadata(row),
        linkedEntries: linkedEntries(userId, row.id).map(entryMetadata),
      });
      const duplicate = findDuplicate();
      if (duplicate) return duplicateResponse(duplicate);

      const { client, key } = configuredStorage();
      const id = crypto.randomUUID();
      const storageKey = `${userId}/${id}.enc`;
      const ciphertext = seal(bytes, key, `documents:${userId}`);
      let row: DocumentRow | undefined;
      try {
        await client.write(storageKey, ciphertext);
        const insert = database.insert(documents).values({
          id,
          userId,
          storageKey,
          sha256,
          mime,
          size: file.size,
          filename: sanitizeFilename(file.name),
          klasse,
          via,
        });
        const target = [documents.userId, documents.sha256];
        row = (
          klasse === "B"
            ? insert.onConflictDoUpdate({ target, set: { klasse } })
            : insert.onConflictDoNothing({ target })
        )
          .returning()
          .get();
      } catch (error) {
        await client.delete(storageKey).catch(() => logEvent("error", "document_upload_cleanup_failed", {}));
        throw error;
      }
      if (row?.id === id) return { duplicate: false, document: metadata(row), linkedEntries: [] };

      await client.delete(storageKey).catch(() => logEvent("error", "document_duplicate_cleanup_failed", {}));
      const existing = findDuplicate();
      if (!existing) throw new TaxYearError(409, "Der Beleg wurde gleichzeitig gelöscht. Lade ihn erneut hoch.");
      return duplicateResponse(existing);
    },

    listDocuments,

    async getDocumentContent(userId: string, id: string) {
      const { storageKey, mime, filename } = ownedDocument(userId, id);
      const { client, key } = configuredStorage();
      const ciphertext = await client.file(storageKey).bytes();
      return { bytes: open(ciphertext, key, `documents:${userId}`), mime, filename };
    },

    async deleteDocument(userId: string, id: string) {
      const row = ownedDocument(userId, id);
      const { client } = configuredStorage();
      const { changes } = database.$client.run(
        `delete from documents where id = ?1 and user_id = ?2
         and not exists (select 1 from entries where document_id = ?1)
         and not exists (select 1 from submissions where protokoll_document_id = ?1)`,
        [id, userId],
      );
      if (!changes) {
        ownedDocument(userId, id);
        throw new TaxYearError(
          409,
          "Der Beleg ist noch mit einem Eintrag oder einem Übermittlungsprotokoll verknüpft.",
        );
      }

      try {
        await client.delete(row.storageKey);
      } catch (error) {
        database.insert(documents).values(row).onConflictDoNothing().run();
        throw error;
      }
    },
  };
}
