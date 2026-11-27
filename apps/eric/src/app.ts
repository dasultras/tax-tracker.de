import { ERIC, EricError, Flag, getEric, isEricInitialized, type Eric } from "@tax-tracker/eric";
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
>;

interface AppDeps {
  run<T>(task: (eric: EricService) => T): Promise<T>;
  isInitialized(): boolean;
}

const cString = t.String({ pattern: "^[^\\x00]*$" });

export function createApp(
  deps: AppDeps = {
    run: (task) => enqueue(() => task(getEric())),
    isInitialized: isEricInitialized,
  },
) {
  return new Elysia()
    .onError(({ code, error, status }) => {
      if (code === "VALIDATION") return status(422, { error: "Invalid request" });
      if (code === "PARSE") return status(400, { error: "Invalid request" });
      if (code === "NOT_FOUND") return status(404, { error: "Not found" });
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
      native: deps.isInitialized() ? ("ready" as const) : ("not_initialized" as const),
    }))
    .post(
      "/validate",
      async ({ body: { xml, datenartVersion, preview, pruefeHinweise } }) => {
        const flags =
          Flag.VALIDIERE | (pruefeHinweise !== false ? Flag.PRUEFE_HINWEISE : 0) | (preview ? Flag.DRUCKE : 0);
        const { code, codeName, fehler, hinweise, pdf } = await deps.run((eric) =>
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
        deps.run((eric) => {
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
        deps.run((eric) =>
          land === undefined ? { landnummern: eric.finanzamtLandNummern() } : { finanzaemter: eric.finanzaemter(land) },
        ),
      { query: t.Object({ land: t.Optional(t.String({ pattern: "^[0-9]{2}$" })) }) },
    );
}
