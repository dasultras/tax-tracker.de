import { DocumentKlasseSchema, DocumentListSchema } from "@tax-tracker/shared/contracts/document";
import { Elysia, status, t } from "elysia";
import { authMacro } from "../auth";
import { createDocumentService, DocumentError, type DocumentStorage } from "../services/documents";

async function documentResponse<T>(action: () => Promise<T>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof DocumentError) return status(error.status, { message: error.message });
    throw error;
  }
}

export function createDocumentRoutes(storage?: DocumentStorage) {
  const documents = createDocumentService(storage);
  return new Elysia({ prefix: "/api/v1/documents" })
    .use(authMacro)
    .post(
      "/",
      ({ user, body, set }) =>
        documentResponse(async () => {
          set.headers["cache-control"] = "no-store";
          const klasse = DocumentKlasseSchema.safeParse(body.klasse ?? "C");
          if (!klasse.success) throw new DocumentError(422, "Wähle Datenklasse B oder C.");
          const result = await documents.uploadDocument(user.id, body.file, klasse.data);
          return result.duplicate ? status(200, result) : status(201, result);
        }),
      {
        auth: true,
        body: t.Object({ file: t.File(), klasse: t.Optional(t.String()) }),
      },
    )
    .get(
      "/",
      ({ user, set }) => {
        set.headers["cache-control"] = "no-store";
        return { documents: documents.listDocuments(user.id) };
      },
      { auth: true, response: DocumentListSchema },
    )
    .get(
      "/:id/content",
      ({ user, params }) =>
        documentResponse(async () => {
          const { bytes, mime, filename } = await documents.getDocumentContent(user.id, params.id);
          const fallback = filename.replace(/[^a-zA-Z0-9._ -]/g, "_");
          const encoded = encodeURIComponent(filename.toWellFormed()).replace(
            /['()*]/g,
            (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
          );
          const body = new ReadableStream({
            start(controller) {
              controller.enqueue(bytes);
              controller.close();
            },
          });
          return new Response(body, {
            headers: {
              "content-type": mime,
              "content-disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
            },
          });
        }),
      { auth: true },
    )
    .delete(
      "/:id",
      ({ user, params }) =>
        documentResponse(async () => {
          await documents.deleteDocument(user.id, params.id);
          return status(204);
        }),
      { auth: true },
    );
}
