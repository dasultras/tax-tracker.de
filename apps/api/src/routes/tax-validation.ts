import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { Elysia, status } from "elysia";
import { authMacro } from "../auth";
import { getValidation, previewTaxYear, validateTaxYear } from "../services/tax-validation";
import { TaxYearError } from "../services/tax-years";
import { yearParams } from "./tax-years";

async function response<T>(value: string, action: (jahr: SupportedTaxYear) => Promise<T>) {
  const jahr = supportedTaxYearSchema.safeParse(Number(value));
  if (!jahr.success) return status(422, { message: "Wähle ein unterstütztes Steuerjahr." });
  try {
    return await action(jahr.data);
  } catch (error) {
    if (error instanceof TaxYearError) return status(error.status, { message: error.message });
    throw error;
  }
}

const options = { auth: true, params: yearParams } as const;

export const taxValidationRoutes = new Elysia({ prefix: "/api/v1/years" })
  .use(authMacro)
  .get(
    "/:jahr/validation",
    ({ user, params }) => response(params.jahr, (jahr) => getValidation(user.id, jahr)),
    options,
  )
  .post(
    "/:jahr/validate",
    ({ user, params }) => response(params.jahr, (jahr) => validateTaxYear(user.id, jahr)),
    options,
  )
  .get(
    "/:jahr/preview.pdf",
    ({ user, params }) => response(params.jahr, (jahr) => previewTaxYear(user.id, jahr)),
    options,
  );
