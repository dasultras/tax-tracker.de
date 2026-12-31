import { YearAngabenSchema } from "@tax-tracker/shared/contracts/tax-year";
import { Elysia, status, t } from "elysia";
import { authMacro } from "../auth";
import { deleteTaxYear, getTaxYear, listTaxYears, TaxYearError, upsertTaxYear } from "../services/tax-years";

export async function yearResponse<T>(action: () => T | Promise<T>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof TaxYearError) return status(error.status, { message: error.message });
    throw error;
  }
}

// UPSTREAM: Elysia numeric coercion tries to mutate Bun's native route params.
export const yearParams = t.Object({ jahr: t.String({ pattern: "^\\d{4}$" }) });

export const taxYearRoutes = new Elysia({ prefix: "/api/v1/years" })
  .use(authMacro)
  .get("/", ({ user }) => listTaxYears(user.id), { auth: true })
  .get("/:jahr", ({ user, params }) => yearResponse(() => getTaxYear(user.id, Number(params.jahr))), {
    auth: true,
    params: yearParams,
  })
  .put(
    "/:jahr",
    ({ user, params, body: { expected, ...angaben } }) =>
      yearResponse(() => upsertTaxYear(user.id, Number(params.jahr), angaben, expected)),
    {
      auth: true,
      params: yearParams,
      body: YearAngabenSchema.safeExtend({ expected: YearAngabenSchema.optional() }),
    },
  )
  .delete(
    "/:jahr",
    ({ user, params }) =>
      yearResponse(() => {
        deleteTaxYear(user.id, Number(params.jahr));
        return status(204);
      }),
    { auth: true, params: yearParams },
  );
