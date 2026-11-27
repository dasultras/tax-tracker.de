import { expect, mock, test } from "bun:test";
import { codeName, ERIC, EricError, Flag, type Meldung, type VorgangResult } from "@tax-tracker/eric";
import { createApp } from "./app";

function mockApp(overrides: Partial<VorgangResult> = {}) {
  const result: VorgangResult = {
    code: ERIC.ERIC_OK,
    codeName: "ERIC_OK",
    ok: true,
    fehler: [],
    hinweise: [],
    rueckgabe: "<private/>",
    serverantwort: "<private/>",
    ...overrides,
  };
  const eric = {
    bearbeiteVorgang: mock(() => result),
    pruefeIdNr: mock(() => true),
    pruefeIBAN: mock(() => false),
    pruefeBIC: mock(() => true),
    pruefeBuFaNummer: mock(() => true),
    makeElsterSteuernummer: mock(() => "9181081508155"),
    finanzamtLandNummern: mock(() => [{ landNr: "51", name: "Nordrhein-Westfalen (51)" }]),
    finanzaemter: mock(() => [{ bufaNr: "5101", name: "Finanzamt Dinslaken" }]),
  };
  const run = mock(async () => {});
  const app = createApp({
    run: async (task) => {
      await run();
      return task(eric);
    },
    isInitialized: () => run.mock.calls.length > 0,
  });
  return { app, eric, run };
}

function request(path: string, body?: object): Request {
  return new Request(new URL(path, "http://localhost").href, {
    ...(body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
}

test("reports liveness without loading the SDK", async () => {
  const response = await createApp().handle(request("/health"));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", native: "not_initialized" });
});

test("reports readiness after a native call, without queueing the health check", async () => {
  const { app, run } = mockApp();
  await app.handle(request("/finanzaemter"));
  const response = await app.handle(request("/health"));
  expect(await response.json()).toEqual({ status: "ok", native: "ready" });
  expect(run).toHaveBeenCalledTimes(1);
});

const errors: Meldung[] = [{ art: "fehler", text: "Invalid field" }];
const hints: Meldung[] = [{ art: "hinweis", text: "Check field" }];
const noMessages: Meldung[] = [];
const xml = "<Elster/>";
const datenartVersion = "ESt_2025";

test.each([
  { code: ERIC.ERIC_OK, fehler: noMessages, hinweise: noMessages, valid: true },
  { code: ERIC.ERIC_GLOBAL_HINWEISE, fehler: noMessages, hinweise: hints, valid: true },
  { code: ERIC.ERIC_GLOBAL_PRUEF_FEHLER, fehler: errors, hinweise: noMessages, valid: false },
  { code: ERIC.ERIC_GLOBAL_PRUEF_FEHLER, fehler: noMessages, hinweise: noMessages, valid: false },
  { code: ERIC.ERIC_OK, fehler: errors, hinweise: noMessages, valid: false },
])("derives validation status from the ERiC code and error list %#", async ({ code, fehler, hinweise, valid }) => {
  const resultCodeName = codeName(code);
  const { app, eric } = mockApp({ code, codeName: resultCodeName, ok: code === ERIC.ERIC_OK, fehler, hinweise });
  const response = await app.handle(request("/validate", { xml, datenartVersion }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ code, codeName: resultCodeName, valid, fehler, hinweise });
  expect(eric.bearbeiteVorgang).toHaveBeenCalledWith(
    xml,
    datenartVersion,
    Flag.VALIDIERE | Flag.PRUEFE_HINWEISE,
    undefined,
  );
});

test("requests an offline preview and returns the PDF as Base64", async () => {
  const { app, eric } = mockApp({ pdf: new TextEncoder().encode("%PDF-") });
  const response = await app.handle(
    request("/validate", { xml, datenartVersion, preview: true, pruefeHinweise: false }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ pdfBase64: "JVBERi0=" });
  expect(eric.bearbeiteVorgang).toHaveBeenCalledWith(xml, datenartVersion, Flag.VALIDIERE | Flag.DRUCKE, {
    druck: { vorschau: true },
  });
});

test("omits the PDF when there is none or the request did not ask for one", async () => {
  const withoutPdf = mockApp();
  const withoutPreview = mockApp({ pdf: new TextEncoder().encode("%PDF-") });
  const requested = await withoutPdf.app.handle(request("/validate", { xml, datenartVersion, preview: true }));
  const notRequested = await withoutPreview.app.handle(request("/validate", { xml, datenartVersion }));
  expect(await requested.json()).not.toHaveProperty("pdfBase64");
  expect(await notRequested.json()).not.toHaveProperty("pdfBase64");
});

test.each([
  ["idnr", "07792563183", "pruefeIdNr", true],
  ["iban", "INVALIDIBAN", "pruefeIBAN", false],
  ["bic", "MARKDEF1100", "pruefeBIC", true],
  ["bufa", "5101", "pruefeBuFaNummer", true],
] as const)("dispatches formal %s checks", async (kind, value, method, ok) => {
  const { app, eric } = mockApp();
  const response = await app.handle(request("/checks", { kind, value }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok });
  expect(eric[method]).toHaveBeenCalledWith(value);
});

const steuernummer = { kind: "steuernummer", steuernummerBescheid: "181/815/08155", landesNr: "91", bufaNr: "9181" };

test("returns the converted tax number on success", async () => {
  const { app, eric } = mockApp();
  const response = await app.handle(request("/checks", steuernummer));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, stnr13: "9181081508155" });
  expect(eric.makeElsterSteuernummer).toHaveBeenCalledWith(
    steuernummer.steuernummerBescheid,
    steuernummer.landesNr,
    steuernummer.bufaNr,
  );
});

test("discards native tax number error details", async () => {
  const { app, eric } = mockApp();
  eric.makeElsterSteuernummer.mockImplementation(() => {
    throw new EricError(
      ERIC.ERIC_GLOBAL_STEUERNUMMER_UNGUELTIG,
      "EricMakeElsterStnr",
      steuernummer.steuernummerBescheid,
    );
  });
  const response = await app.handle(request("/checks", steuernummer));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: false });
});

test("discards unexpected error details", async () => {
  const { app, eric } = mockApp();
  eric.makeElsterSteuernummer.mockImplementation(() => {
    throw new Error(steuernummer.steuernummerBescheid);
  });
  const response = await app.handle(request("/checks", steuernummer));
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "ERiC request failed" });
});

test("lists Finanzamt land numbers or offices for a specific land", async () => {
  const { app, eric } = mockApp();
  const lands = await app.handle(request("/finanzaemter"));
  expect(lands.status).toBe(200);
  expect(await lands.json()).toEqual({ landnummern: [{ landNr: "51", name: "Nordrhein-Westfalen (51)" }] });
  const offices = await app.handle(request("/finanzaemter?land=51"));
  expect(offices.status).toBe(200);
  expect(await offices.json()).toEqual({ finanzaemter: [{ bufaNr: "5101", name: "Finanzamt Dinslaken" }] });
  expect(eric.finanzaemter).toHaveBeenCalledWith("51");
});

test("returns 404 for unknown Finanzamt land numbers", async () => {
  const { app, eric } = mockApp();
  eric.finanzaemter.mockImplementation(() => {
    throw new EricError(ERIC.ERIC_GLOBAL_UTI_COUNTRY_NOT_SUPPORTED, "EricHoleFinanzaemter");
  });
  const response = await app.handle(request("/finanzaemter?land=99"));
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Unknown Finanzamt land number" });
});

test.each([
  ["/checks", { kind: "iban", value: { iban: "DE99999999999999999999" } }],
  ["/checks", { kind: "idnr", value: "12345678999\0" }],
  ["/checks", { ...steuernummer, landesNr: null }],
  ["/validate", { xml: "<IBAN>DE99999999999999999999</IBAN>", datenartVersion: 2025 }],
  ["/finanzaemter?land=181%2F815%2F08155", undefined],
] as const)("rejects invalid inputs without including any request values from %s", async (path, body) => {
  const { app, run } = mockApp();
  const response = await app.handle(request(path, body));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: "Invalid request" });
  expect(run).not.toHaveBeenCalled();
});

test("discards malformed JSON parser details", async () => {
  const { app, run } = mockApp();
  const response = await app.handle(
    new Request("http://localhost/checks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"kind":"iban","value":"DE99999999999999999999"',
    }),
  );
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Invalid request" });
  expect(run).not.toHaveBeenCalled();
});
