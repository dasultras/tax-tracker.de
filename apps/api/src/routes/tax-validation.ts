import { ResolveTransmissionInputSchema, SubmitInputSchema } from "@tax-tracker/shared/contracts/certificate";
import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { Elysia, status } from "elysia";
import { authMacro } from "../auth";
import { createDocumentService, type DocumentStorage } from "../services/documents";
import { getValidation, previewTaxYear, submitTaxYear, validateTaxYear } from "../services/tax-validation";
import { resolveUnconfirmedTransmission } from "../services/tax-years";
import { yearParams, yearResponse } from "./tax-years";

export function supportedYearResponse<T>(value: string, action: (jahr: SupportedTaxYear) => Promise<T>) {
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
      ({ user, params }) => supportedYearResponse(params.jahr, (jahr) => getValidation(user.id, jahr)),
      options,
    )
    .post(
      "/:jahr/validate",
      ({ user, params }) => supportedYearResponse(params.jahr, (jahr) => validateTaxYear(user.id, jahr)),
      options,
    )
    .get(
      "/:jahr/preview.pdf",
      ({ user, params }) => supportedYearResponse(params.jahr, (jahr) => previewTaxYear(user.id, jahr)),
      options,
    )
    .post(
      "/:jahr/submit",
      ({ user, params, body, set }) => {
        set.headers["cache-control"] = "no-store";
        return supportedYearResponse(params.jahr, (jahr) => submitTaxYear(user.id, jahr, body, documents));
      },
      { ...options, body: SubmitInputSchema },
    )
    .post(
      "/:jahr/outcome",
      ({ user, params, body }) =>
        supportedYearResponse(params.jahr, async (jahr) => {
          resolveUnconfirmedTransmission(user.id, jahr, body);
          return status(204);
        }),
      { ...options, body: ResolveTransmissionInputSchema },
    );
}
