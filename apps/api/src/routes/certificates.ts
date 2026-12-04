import { CertificateListSchema } from "@tax-tracker/shared/contracts/certificate";
import { Elysia, status, t } from "elysia";
import { authMacro } from "../auth";
import { deleteCertificate, listCertificates, uploadCertificate } from "../services/certificates";
import { yearResponse } from "./tax-years";

export const certificateRoutes = new Elysia({ prefix: "/api/v1/certificates" })
  .use(authMacro)
  .onBeforeHandle(({ set }) => {
    set.headers["cache-control"] = "no-store";
  })
  .get("/", ({ user }) => ({ certificates: listCertificates(user.id) }), {
    auth: true,
    response: CertificateListSchema,
  })
  .post(
    "/",
    ({ user, body }) =>
      yearResponse(async () => status(201, await uploadCertificate(user.id, body.file, body.pin ?? "", body.label))),
    {
      auth: true,
      body: t.Object({ file: t.Optional(t.File()), pin: t.Optional(t.String()), label: t.Optional(t.String()) }),
    },
  )
  .delete(
    "/:id",
    ({ user, params }) =>
      yearResponse(() => {
        deleteCertificate(user.id, params.id);
        return status(204);
      }),
    { auth: true },
  );
