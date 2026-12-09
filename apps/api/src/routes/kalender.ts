import { AusnahmeSchema, RegelEndeSchema, TagesregelSchema } from "@tax-tracker/shared/contracts/kalender";
import { Elysia, status, t } from "elysia";
import { authMacro } from "../auth";
import {
  addAusnahme,
  addRegel,
  deleteAusnahme,
  deleteRegel,
  endRegel,
  getKalender,
  replaceAusnahme,
} from "../services/kalender";
import { yearParams, yearResponse } from "./tax-years";

const idParams = t.Object({ id: t.String({ minLength: 1 }) });

export const kalenderRoutes = new Elysia({ prefix: "/api/v1/kalender" })
  .use(authMacro)
  .get("/:jahr", ({ user, params }) => yearResponse(() => getKalender(user.id, Number(params.jahr))), {
    auth: true,
    params: yearParams,
  })
  .post("/regeln", ({ user, body }) => yearResponse(() => addRegel(user.id, body)), {
    auth: true,
    body: TagesregelSchema,
  })
  .patch("/regeln/:id", ({ user, params, body }) => yearResponse(() => endRegel(user.id, params.id, body)), {
    auth: true,
    params: idParams,
    body: RegelEndeSchema,
  })
  .delete(
    "/regeln/:id",
    ({ user, params }) =>
      yearResponse(() => {
        deleteRegel(user.id, params.id);
        return status(204);
      }),
    { auth: true, params: idParams },
  )
  .post("/ausnahmen", ({ user, body }) => yearResponse(() => addAusnahme(user.id, body)), {
    auth: true,
    body: AusnahmeSchema,
  })
  .put("/ausnahmen/:id", ({ user, params, body }) => yearResponse(() => replaceAusnahme(user.id, params.id, body)), {
    auth: true,
    params: idParams,
    body: AusnahmeSchema,
  })
  .delete(
    "/ausnahmen/:id",
    ({ user, params }) =>
      yearResponse(() => {
        deleteAusnahme(user.id, params.id);
        return status(204);
      }),
    { auth: true, params: idParams },
  );
