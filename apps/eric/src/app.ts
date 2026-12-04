import { ERIC, EricError, Flag, getEric, isEricInitialized, PIN_PATTERN, type Eric } from "@tax-tracker/eric";
import { open, seal } from "@tax-tracker/shared/crypto";
import { Elysia, t } from "elysia";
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
  | "getErrormessagesFromXMLAnswer"
>;

interface AppDeps {
  run<T>(task: (eric: EricService) => T): Promise<T>;
  isInitialized(): boolean;
  certKey?: Uint8Array;
}

const cString = t.String({ pattern: "^[^\\x00]*$" });
const MAX_PFX_BYTES = 256 * 1024;
// WHY: seal() prepends version, IV and auth tag to the PFX.
const SEALED_HEADER_BYTES = 29;
const base64 = (maxBytes: number) =>
  t.String({
    minLength: 4,
    maxLength: Math.ceil(maxBytes / 3) * 4,
    pattern: "^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$",
  });
const pin = t.String({ pattern: PIN_PATTERN.source });
const userId = t.String({ minLength: 1, maxLength: 255, pattern: "^[^\\x00-\\x1f]+$" });
const CERTIFICATE_FUNCTIONS = new Set(["EricZertifikatOeffnenAusBytes", "EricHoleZertifikatEigenschaften"]);
const unconfigured = { error: "Certificate storage is not configured" } as const;
const invalidCertificate = { error: "Invalid certificate or PIN" } as const;

export function createApp({
  run = (task) => enqueue(() => task(getEric())),
  isInitialized = isEricInitialized,
  certKey,
}: Partial<AppDeps> = {}) {
  return new Elysia()
    .onError(({ code, error, status }) => {
      if (code === "VALIDATION") return status(422, { error: "Invalid request" });
      if (code === "PARSE") return status(400, { error: "Invalid request" });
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
          Flag.VALIDIERE | (pruefeHinweise !== false ? Flag.PRUEFE_HINWEISE : 0) | (preview ? Flag.DRUCKE : 0);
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
        };
      },
      {
        body: t.Object({
          xml: cString,
          datenartVersion: cString,
          preview: t.Optional(t.Boolean()),
          pruefeHinweise: t.Optional(t.Boolean()),
        }),
      },
    )
    .post(
      "/checks",
      ({ body }) =>
        run((eric) => {
          switch (body.kind) {
            case "idnr":
              return { ok: eric.pruefeIdNr(body.value) };
            case "iban":
              return { ok: eric.pruefeIBAN(body.value) };
            case "bic":
              return { ok: eric.pruefeBIC(body.value) };
            case "bufa":
              return { ok: eric.pruefeBuFaNummer(body.value) };
            case "steuernummer":
              try {
                const stnr13 = eric.makeElsterSteuernummer(body.steuernummerBescheid, body.landesNr, body.bufaNr);
                return { ok: true, stnr13 };
              } catch (error) {
                if (error instanceof EricError && error.fn === "EricMakeElsterStnr") return { ok: false };
                throw error;
              }
          }
        }),
      {
        body: t.Union([
          t.Object({
            kind: t.Union([t.Literal("idnr"), t.Literal("iban"), t.Literal("bic"), t.Literal("bufa")]),
            value: cString,
          }),
          t.Object({
            kind: t.Literal("steuernummer"),
            steuernummerBescheid: cString,
            landesNr: cString,
            bufaNr: cString,
          }),
        ]),
      },
    )
    .get(
      "/finanzaemter",
      ({ query: { land } }) =>
        run((eric) =>
          land === undefined ? { landnummern: eric.finanzamtLandNummern() } : { finanzaemter: eric.finanzaemter(land) },
        ),
      { query: t.Object({ land: t.Optional(t.String({ pattern: "^[0-9]{2}$" })) }) },
    )
    .post(
      "/certificates/seal",
      async ({ body, status }) => {
        if (!certKey) return status(503, unconfigured);
        const pfx = Buffer.from(body.pfxBase64, "base64");
        try {
          if (pfx.length > MAX_PFX_BYTES) return status(422, { error: "Invalid request" });
          const { tokenTyp, registrierertyp, test, validUntil } = await run((eric) =>
            eric.inspectCertificate(pfx, body.pin),
          );
          if (tokenTyp !== "Software" || registrierertyp === "Organisation" || !validUntil)
            return status(422, { error: "Unsupported certificate" });
          if (validUntil <= `${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}Z`)
            return status(422, { error: "Certificate expired" });
          const pfxEnc = seal(pfx, certKey, `certificates:${body.userId}`);
          return { pfxEncBase64: Buffer.from(pfxEnc).toString("base64"), test, validUntil };
        } finally {
          pfx.fill(0);
        }
      },
      { body: t.Object({ pfxBase64: base64(MAX_PFX_BYTES), pin, userId }) },
    )
    .post(
      "/submit",
      async ({ body, status }) => {
        if (!certKey) return status(503, unconfigured);
        let pfx: Uint8Array;
        try {
          pfx = open(Buffer.from(body.pfxEncBase64, "base64"), certKey, `certificates:${body.userId}`);
        } catch {
          return status(422, invalidCertificate);
        }
        try {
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
            ...(antwort?.fehlertextTH ? { fehlertextTH: antwort.fehlertextTH } : {}),
            ...(antwort?.ndhXml ? { ndhXml: antwort.ndhXml } : {}),
            ...(pdf ? { pdfBase64: Buffer.from(pdf).toString("base64") } : {}),
          };
        } finally {
          pfx.fill(0);
        }
      },
      {
        body: t.Object({
          xml: cString,
          datenartVersion: cString,
          pfxEncBase64: base64(MAX_PFX_BYTES + SEALED_HEADER_BYTES),
          pin,
          userId,
          fussText: t.Optional(cString),
        }),
      },
    );
}
