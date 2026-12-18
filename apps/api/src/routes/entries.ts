import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import { Elysia, status, t } from "elysia";
import { authMacro } from "../auth";
import { createEntry, deleteEntry, listEntries, updateEntry } from "../services/entries";
import { yearParams, yearResponse } from "./tax-years";

const entryParams = t.Composite([yearParams, t.Object({ id: t.String({ minLength: 1 }) })]);

export const entryRoutes = new Elysia({ prefix: "/api/v1/years/:jahr/entries" })
  .use(authMacro)
  .get("/", ({ user, params, query }) => yearResponse(() => listEntries(user.id, Number(params.jahr), query)), {
    auth: true,
    params: yearParams,
    query: t.Object({ kind: t.Optional(t.String()) }),
  })
  .post("/", ({ user, params, body }) => yearResponse(() => createEntry(user.id, Number(params.jahr), body)), {
    auth: true,
    params: yearParams,
    body: EntrySchema,
  })
  .put(
    "/:id",
    ({ user, params, body, headers }) =>
      yearResponse(() =>
        updateEntry(user.id, Number(params.jahr), params.id, body, {
          expectedUpdatedAt: headers["x-expected-updated-at"],
        }),
      ),
    {
      auth: true,
      params: entryParams,
      headers: t.Object({ "x-expected-updated-at": t.String({ format: "date-time" }) }),
      body: EntrySchema,
    },
  )
  .delete(
    "/:id",
    ({ user, params }) =>
      yearResponse(() => {
        deleteEntry(user.id, Number(params.jahr), params.id);
        return status(204);
      }),
    { auth: true, params: entryParams },
  );
