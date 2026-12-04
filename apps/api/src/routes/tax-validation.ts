import { SubmitInputSchema } from "@tax-tracker/shared/contracts/certificate";
import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { Elysia, status } from "elysia";
import { authMacro } from "../auth";
import { createDocumentService, type DocumentStorage } from "../services/documents";
import { getValidation, previewTaxYear, submitTaxYear, validateTaxYear } from "../services/tax-validation";
import { yearParams, yearResponse } from "./tax-years";

function response<T>(value: string, action: (jahr: SupportedTaxYear) => Promise<T>) {
  const jahr = supportedTaxYearSchema.safeParse(Number(value));
  if (!jahr.success) return status(422, { message: "Wähle ein unterstütztes Steuerjahr." });
  return yearResponse(() => action(jahr.data));
}

const options = { auth: true, params: yearParams } as const;

export function createTaxValidationRoutes(storage?: DocumentStorage) {
  const documents = createDocumentService(storage);
  return new Elysia({ prefix: "/api/v1/years" })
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
    )
    .post(
      "/:jahr/submit",
      ({ user, params, body, set }) => {
        set.headers["cache-control"] = "no-store";
        return response(params.jahr, (jahr) => submitTaxYear(user.id, jahr, body, documents));
      },
      { ...options, body: SubmitInputSchema },
    );
}
