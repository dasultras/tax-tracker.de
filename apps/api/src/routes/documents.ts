import { DocumentKlasseSchema, DocumentListSchema } from "@tax-tracker/shared/contracts/document";
import { Elysia, status, t } from "elysia";
import { authMacro, isAllowedUser } from "../auth";
import { documentsPath, takeUpload, uploadPath } from "../services/document-uploads";
import { createDocumentService, type DocumentStorage } from "../services/documents";
import { TaxYearError } from "../services/tax-years";
import { yearResponse } from "./tax-years";

export function createDocumentRoutes(storage?: DocumentStorage) {
  const documents = createDocumentService(storage);
  return new Elysia({ prefix: documentsPath })
    .use(authMacro)
    .options(uploadPath, ({ set }) => {
      set.headers["access-control-allow-origin"] = "*";
      set.headers["access-control-allow-methods"] = "POST";
      set.headers["access-control-allow-headers"] = "Authorization";
      return status(204);
    })
    .post(
      uploadPath,
      async ({ request, set }) => {
        set.headers["access-control-allow-origin"] = "*";
        set.headers["cache-control"] = "no-store";
        const grant = takeUpload(request.headers.get("authorization"));
        if (!grant || !(await isAllowedUser(grant.userId)))
          return status(403, { message: "Ungültige Upload-Adresse." });
        const body = await request.formData().catch(() => null);
        const file = body?.get("file");
        if (!(file instanceof File) || !body || [...body.keys()].length !== 1)
          return status(422, { message: "Wähle genau eine Datei." });
        return yearResponse(async () => {
          const { document } = await documents.uploadDocument(grant.userId, file, "C", grant.via);
          if (document.klasse === "B") return status(409, { message: "Diese Datei liegt bereits in der Web-App." });
          return status(204);
        });
      },
      { parse: "none" },
    )
    .post(
      "/",
      ({ user, body, set }) =>
        yearResponse(async () => {
          set.headers["cache-control"] = "no-store";
          const klasse = DocumentKlasseSchema.safeParse(body.klasse ?? "C");
          if (!klasse.success) throw new TaxYearError(422, "Wähle Datenklasse B oder C.");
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
      ({ user, params, query }) =>
        yearResponse(async () => {
          const { bytes, mime, filename } = await documents.getDocumentContent(user.id, params.id);
          const fallback = filename.replace(/[^a-zA-Z0-9._ -]/g, "_");
          const encoded = encodeURIComponent(filename.toWellFormed()).replace(
            /['()*]/g,
            (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
          );
          return new Response(Buffer.from(bytes), {
            headers: {
              "content-type": mime,
              "content-disposition": `${query.inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encoded}`,
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
            },
          });
        }),
      { auth: true, query: t.Object({ inline: t.Optional(t.Literal("1")) }) },
    )
    .delete(
      "/:id",
      ({ user, params }) =>
        yearResponse(async () => {
          await documents.deleteDocument(user.id, params.id);
          return status(204);
        }),
      { auth: true },
    );
}
