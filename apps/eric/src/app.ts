import { ERIC, EricError, Flag, getEric, localValidationFlag, isEricInitialized, type Eric } from "@tax-tracker/eric";
import { CERTIFICATE_MAX_BYTES, isCertificateExpired } from "@tax-tracker/shared/contracts/certificate";
import {
  BelegAbrufRequestSchema,
  BelegFreischaltungRequestSchema,
  CheckRequestSchema,
  FinanzaemterQuerySchema,
  SealRequestSchema,
  SubmitRequestSchema,
  ValidateRequestSchema,
  type CertificateError,
  type CheckResponse,
  type FinanzaemterResponse,
  type LandnummernResponse,
  type SealResponse,
  type SteuernummerResponse,
  type StorageError,
  type SubmissionReport,
  type SubmitRequest,
  type ValidationReport,
} from "@tax-tracker/shared/contracts/eric";
import { open, seal } from "@tax-tracker/shared/crypto";
import { Elysia, status } from "elysia";
import { rufeBelegeAb, schalteBelegeFrei } from "./belege";
import { enqueue } from "./queue";

type EricService = Pick<
  Eric,
  | "bearbeiteVorgang"
  | "pruefeIdNr"
  | "pruefeIBAN"
  | "pruefeBIC"
  | "pruefeBuFaNummer"
  | "makeElsterSteuernummer"
  | "finanzamtLandNummern"
  | "finanzaemter"
  | "inspectCertificate"
  | "dekodiereBelege"
  | "getErrormessagesFromXMLAnswer"
>;

interface AppDeps {
  run<T>(task: (eric: EricService) => T): Promise<T>;
  isInitialized(): boolean;
  certKey?: Uint8Array;
}

const CERTIFICATE_FUNCTIONS = new Set(["EricZertifikatOeffnenAusBytes", "EricHoleZertifikatEigenschaften"]);
const unconfigured: StorageError = { error: "Certificate storage is not configured" };
const invalidRequest: CertificateError = { error: "Invalid request" };
const invalidCertificate: CertificateError = { error: "Invalid certificate or PIN" };

export function createApp({
  run = (task) => enqueue(() => task(getEric())),
  isInitialized = isEricInitialized,
  certKey,
}: Partial<AppDeps> = {}) {
  async function withCertificate<T>(
    { pfxEncBase64, userId }: Pick<SubmitRequest, "pfxEncBase64" | "userId">,
    task: (pfx: Uint8Array) => Promise<T>,
  ) {
    if (!certKey) return status(503, unconfigured);
    let pfx: Uint8Array;
    try {
      pfx = open(Buffer.from(pfxEncBase64, "base64"), certKey, `certificates:${userId}`);
    } catch {
      return status(422, invalidCertificate);
    }
    try {
      return await task(pfx);
    } finally {
      pfx.fill(0);
    }
  }

  return new Elysia()
    .onError(({ code, error }) => {
      if (code === "VALIDATION") return status(422, invalidRequest);
      if (code === "PARSE") return status(400, invalidRequest);
      if (code === "NOT_FOUND") return status(404, { error: "Not found" });
      // INVARIANT: all ERIC_CRYPT_* codes share the 610201xxx range.
      if (error instanceof EricError && CERTIFICATE_FUNCTIONS.has(error.fn) && Math.floor(error.code / 1000) === 610201)
        return status(422, invalidCertificate);
      // UPSTREAM: ERiC reports an unknown Finanzamt land number as an unsupported UTI country.
      if (
        error instanceof EricError &&
        error.fn === "EricHoleFinanzaemter" &&
        error.code === ERIC.ERIC_GLOBAL_UTI_COUNTRY_NOT_SUPPORTED
      )
        return status(404, { error: "Unknown Finanzamt land number" });
      return status(500, { error: "ERiC request failed" });
    })
    .get("/health", () => ({
      status: "ok" as const,
      native: isInitialized() ? ("ready" as const) : ("not_initialized" as const),
    }))
    .post(
      "/validate",
      async ({ body: { xml, datenartVersion, preview, pruefeHinweise } }) => {
        const flags =
          localValidationFlag(datenartVersion) |
          (pruefeHinweise !== false ? Flag.PRUEFE_HINWEISE : 0) |
          (preview ? Flag.DRUCKE : 0);
        const { code, codeName, fehler, hinweise, pdf } = await run((eric) =>
          eric.bearbeiteVorgang(xml, datenartVersion, flags, preview ? { druck: { vorschau: true } } : undefined),
        );
        return {
          code,
          codeName,
          valid: fehler.length === 0 && (code === ERIC.ERIC_OK || code === ERIC.ERIC_GLOBAL_HINWEISE),
          fehler,
          hinweise,
          ...(preview && pdf ? { pdfBase64: Buffer.from(pdf).toString("base64") } : {}),
        } satisfies ValidationReport;
      },
      { body: ValidateRequestSchema },
    )
    .post(
      "/checks",
      ({ body }) =>
        run((eric) => {
          switch (body.kind) {
            case "idnr":
              return { ok: eric.pruefeIdNr(body.value) } satisfies CheckResponse;
            case "iban":
              return { ok: eric.pruefeIBAN(body.value) } satisfies CheckResponse;
            case "bic":
              return { ok: eric.pruefeBIC(body.value) } satisfies CheckResponse;
            case "bufa":
              return { ok: eric.pruefeBuFaNummer(body.value) } satisfies CheckResponse;
            case "steuernummer":
              try {
                const stnr13 = eric.makeElsterSteuernummer(body.steuernummerBescheid, body.landesNr, body.bufaNr);
                return { ok: true, stnr13 } satisfies SteuernummerResponse;
              } catch (error) {
                if (error instanceof EricError && error.fn === "EricMakeElsterStnr")
                  return { ok: false } satisfies SteuernummerResponse;
                throw error;
              }
          }
        }),
      { body: CheckRequestSchema },
    )
    .get(
      "/finanzaemter",
      ({ query: { land } }) =>
        run((eric) =>
          land === undefined
            ? ({ landnummern: eric.finanzamtLandNummern() } satisfies LandnummernResponse)
            : ({ finanzaemter: eric.finanzaemter(land) } satisfies FinanzaemterResponse),
        ),
      { query: FinanzaemterQuerySchema },
    )
    .post(
      "/certificates/seal",
      async ({ body }) => {
        if (!certKey) return status(503, unconfigured);
        const pfx = Buffer.from(body.pfxBase64, "base64");
        try {
          if (pfx.length > CERTIFICATE_MAX_BYTES) return status(422, invalidRequest);
          const { tokenTyp, registrierertyp, test, validUntil } = await run((eric) =>
            eric.inspectCertificate(pfx, body.pin),
          );
          if (tokenTyp !== "Software" || registrierertyp === "Organisation" || !validUntil)
            return status(422, { error: "Unsupported certificate" } satisfies CertificateError);
          if (isCertificateExpired(validUntil))
            return status(422, { error: "Certificate expired" } satisfies CertificateError);
          const pfxEnc = seal(pfx, certKey, `certificates:${body.userId}`);
          return { pfxEncBase64: Buffer.from(pfxEnc).toString("base64"), test, validUntil } satisfies SealResponse;
        } finally {
          pfx.fill(0);
        }
      },
      { body: SealRequestSchema },
    )
    .post(
      "/submit",
      ({ body }) =>
        withCertificate(body, async (pfx) => {
          const { vorgang, antwort } = await run((eric) => {
            const result = eric.bearbeiteVorgang(
              body.xml,
              body.datenartVersion,
              // UPSTREAM: ERiC rejects PRUEFE_HINWEISE with SENDE (ERIC_GLOBAL_UNGUELTIGE_FLAG_KOMBINATION).
              Flag.VALIDIERE | Flag.SENDE | Flag.DRUCKE,
              {
                druck: { vorschau: false, ...(body.fussText ? { fussText: body.fussText } : {}) },
                crypto: { pfx, pin: body.pin },
              },
            );
            const meldungen = result.serverantwort
              ? eric.getErrormessagesFromXMLAnswer(result.serverantwort)
              : undefined;
            return { vorgang: result, antwort: meldungen?.code === ERIC.ERIC_OK ? meldungen : undefined };
          });
          const { code, codeName, fehler, hinweise, telenummer, pdf } = vorgang;
          return {
            code,
            codeName,
            valid: fehler.length === 0 && (code === ERIC.ERIC_OK || code === ERIC.ERIC_GLOBAL_HINWEISE),
            fehler,
            hinweise,
            ...(telenummer ? { telenummer } : {}),
            ...(antwort?.transferticket ? { transferticket: antwort.transferticket } : {}),
            ...(antwort?.returncodeTH ? { returncodeTH: antwort.returncodeTH } : {}),
            ...(pdf ? { pdfBase64: Buffer.from(pdf).toString("base64") } : {}),
          } satisfies SubmissionReport;
        }),
      { body: SubmitRequestSchema },
    )
    .post(
      "/belege/freischalten",
      ({ body }) =>
        withCertificate(body, (pfx) => run((eric) => schalteBelegeFrei(eric, body, { pfx, pin: body.pin }))),
      { body: BelegFreischaltungRequestSchema },
    )
    .post(
      "/belege/abrufen",
      ({ body }) => withCertificate(body, (pfx) => run((eric) => rufeBelegeAb(eric, body, { pfx, pin: body.pin }))),
      { body: BelegAbrufRequestSchema },
    );
}
