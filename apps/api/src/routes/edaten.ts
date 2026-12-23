import { EdatenImportSchema, EdatenZugangSchema } from "@tax-tracker/shared/contracts/edaten";
import { Elysia, status } from "elysia";
import { authMacro } from "../auth";
import { activateEdaten, importEdaten, previewEdaten } from "../services/edaten";
import { supportedYearResponse } from "./tax-validation";
import { yearParams, yearResponse } from "./tax-years";

export const edatenRoutes = new Elysia({ prefix: "/api/v1" })
  .use(authMacro)
  .onBeforeHandle(({ set }) => {
    set.headers["cache-control"] = "no-store";
  })
  .post(
    "/edaten/freischaltung",
    ({ user, body }) =>
      yearResponse(async () => {
        await activateEdaten(user.id, body);
        return status(204);
      }),
    { auth: true, body: EdatenZugangSchema },
  )
  .post(
    "/years/:jahr/edaten",
    ({ user, params, body }) => supportedYearResponse(params.jahr, (jahr) => previewEdaten(user.id, jahr, body)),
    { auth: true, params: yearParams, body: EdatenZugangSchema },
  )
  .post(
    "/years/:jahr/edaten/import",
    ({ user, params, body }) =>
      supportedYearResponse(params.jahr, async (jahr) => {
        importEdaten(user.id, jahr, body);
        return status(204);
      }),
    { auth: true, params: yearParams, body: EdatenImportSchema },
  );
