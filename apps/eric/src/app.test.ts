import { describe, expect, mock, test } from "bun:test";
import {
  codeName,
  ERIC,
  EricError,
  Flag,
  type Meldung,
  type VorgangResult,
  type ZertifikatEigenschaften,
} from "@tax-tracker/eric";
import { open } from "@tax-tracker/shared/crypto";
import { createApp } from "./app";

const certKey = Buffer.alloc(32, 9);

function mockApp(overrides: Partial<VorgangResult> = {}, key: Uint8Array | null = certKey) {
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
    bearbeiteVorgang: mock((_xml: string, _datenartVersion: string, _flags?: number, _options?: object) => result),
    pruefeIdNr: mock(() => true),
    pruefeIBAN: mock(() => false),
    pruefeBIC: mock(() => true),
    pruefeBuFaNummer: mock(() => true),
    makeElsterSteuernummer: mock(() => "9181081508155"),
    finanzamtLandNummern: mock(() => [{ landNr: "51", name: "Nordrhein-Westfalen (51)" }]),
    finanzaemter: mock(() => [{ bufaNr: "5101", name: "Finanzamt Dinslaken" }]),
    inspectCertificate: mock((_pfx: Uint8Array, _pin: string): ZertifikatEigenschaften => ({
      tokenTyp: "Software",
      registrierertyp: "Person",
      test: true,
      validUntil: "20990101000000Z",
    })),
    getErrormessagesFromXMLAnswer: mock((_serverantwort: string) => ({
      code: ERIC.ERIC_OK as number,
      transferticket: "et0123456789",
      returncodeTH: "601015001",
      fehlertextTH: "Hersteller-ID unbekannt",
      ndhXml: "<EricGetErrormessagesFromXMLAnswer/>",
    })),
  };
  const run = mock(async () => {});
  const app = createApp({
    run: async (task) => {
      await run();
      return task(eric);
    },
    isInitialized: () => run.mock.calls.length > 0,
    certKey: key ?? undefined,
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
  ["/validate", { xml: "a\0b", datenartVersion }],
  ["/validate", { xml, datenartVersion, preview: "true" }],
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

describe("certificates", () => {
  const pin = "Geheim 1!";
  const pfx = Buffer.from("plaintext-pfx-bytes");
  const userId = "user-1";
  const seal = { pfxBase64: pfx.toString("base64"), pin, userId };

  function expectNoSecrets(text: string) {
    expect(text).not.toContain(pin);
    expect(text).not.toContain(seal.pfxBase64);
    expect(text).not.toContain("plaintext-pfx");
  }

  async function sealed(app: ReturnType<typeof mockApp>["app"]) {
    const response = await app.handle(request("/certificates/seal", seal));
    return (await response.json()) as { pfxEncBase64: string };
  }

  test("seals a personal software certificate and wipes the plaintext", async () => {
    const { app, eric } = mockApp();
    const response = await app.handle(request("/certificates/seal", seal));
    const text = await response.text();
    expect(response.status).toBe(200);
    expectNoSecrets(text);
    const body = JSON.parse(text) as { pfxEncBase64: string; test: boolean; validUntil: string };
    expect(body).toEqual({ pfxEncBase64: expect.any(String), test: true, validUntil: "20990101000000Z" });
    expect(
      Buffer.from(open(Buffer.from(body.pfxEncBase64, "base64"), certKey, `certificates:${userId}`)).toString(),
    ).toBe("plaintext-pfx-bytes");
    expect(() => open(Buffer.from(body.pfxEncBase64, "base64"), certKey, "certificates:other")).toThrow();
    const [inspected, inspectedPin] = eric.inspectCertificate.mock.calls[0]!;
    expect(inspectedPin).toBe(pin);
    expect(inspected.every((byte) => byte === 0)).toBe(true);
  });

  test.each([
    [{ tokenTyp: "Sicherheitsstick" }, "Unsupported certificate"],
    [{ tokenTyp: undefined }, "Unsupported certificate"],
    [{ registrierertyp: "Organisation" }, "Unsupported certificate"],
    [{ validUntil: undefined }, "Unsupported certificate"],
    [{ validUntil: "20000101000000Z" }, "Certificate expired"],
  ])("rejects certificate %j", async (properties, error) => {
    const { app, eric } = mockApp();
    eric.inspectCertificate.mockImplementation(() => ({
      tokenTyp: "Software",
      registrierertyp: "Person",
      test: false,
      validUntil: "20990101000000Z",
      ...properties,
    }));
    const response = await app.handle(request("/certificates/seal", seal));
    const text = await response.text();
    expect(response.status).toBe(422);
    expect(JSON.parse(text)).toEqual({ error });
    expectNoSecrets(text);
    expect(eric.inspectCertificate.mock.calls[0]![0].every((byte) => byte === 0)).toBe(true);
  });

  test.each([ERIC.ERIC_CRYPT_E_PIN_WRONG, ERIC.ERIC_CRYPT_E_P12_READ, ERIC.ERIC_CRYPT_E_PIN_LOCKED])(
    "maps certificate error %d to 422 without details",
    async (code) => {
      const { app, eric } = mockApp();
      eric.inspectCertificate.mockImplementation(() => {
        throw new EricError(code, "EricZertifikatOeffnenAusBytes", pin);
      });
      const response = await app.handle(request("/certificates/seal", seal));
      const text = await response.text();
      expect(response.status).toBe(422);
      expect(JSON.parse(text)).toEqual({ error: "Invalid certificate or PIN" });
      expectNoSecrets(text);
    },
  );

  test("keeps non-certificate ERiC failures as server errors", async () => {
    const { app, eric } = mockApp();
    eric.inspectCertificate.mockImplementation(() => {
      throw new EricError(ERIC.ERIC_GLOBAL_UNKNOWN, "EricZertifikatOeffnenAusBytes", pin);
    });
    const response = await app.handle(request("/certificates/seal", seal));
    const text = await response.text();
    expect(response.status).toBe(500);
    expectNoSecrets(text);
  });

  test.each([
    { ...seal, pin: "123\n456" },
    { ...seal, pin: "123\u0000456" },
    { ...seal, pin: "pinü123" },
    { ...seal, pin: "" },
    { ...seal, userId: "" },
    { ...seal, pfxBase64: "" },
    { ...seal, pfxBase64: "not base64!" },
    { ...seal, pfxBase64: "A" },
    { ...seal, pfxBase64: Buffer.alloc(256 * 1024 + 3).toString("base64") },
    { ...seal, pfxBase64: Buffer.alloc(256 * 1024 + 1).toString("base64") },
  ])("rejects invalid seal input %#", async (body) => {
    const { app, run } = mockApp();
    const response = await app.handle(request("/certificates/seal", body));
    const text = await response.text();
    expect(response.status).toBe(422);
    expect(JSON.parse(text)).toEqual({ error: "Invalid request" });
    expect(text).not.toContain("123");
    expect(run).not.toHaveBeenCalled();
  });

  test.each([
    { xml: "a\0b" },
    { datenartVersion: "a\0b" },
    { fussText: "a\0b" },
    { userId: "a\0b" },
    { userId: "x".repeat(256) },
    { pin: "123\n456" },
    { pfxEncBase64: "AA=A" },
    { pfxEncBase64: Buffer.alloc(256 * 1024 + 32).toString("base64") },
  ])("rejects invalid submit input before opening the certificate %#", async (invalid) => {
    const { app, run } = mockApp();
    const response = await app.handle(
      request("/submit", { xml, datenartVersion, pin, userId, pfxEncBase64: "AAAA", ...invalid }),
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "Invalid request" });
    expect(run).not.toHaveBeenCalled();
  });

  test.each(["/certificates/seal", "/submit"])("requires CERT_KEY for %s", async (path) => {
    const { app, run } = mockApp({}, null);
    const response = await app.handle(request(path, { ...seal, pfxEncBase64: seal.pfxBase64, xml, datenartVersion }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Certificate storage is not configured" });
    expect(run).not.toHaveBeenCalled();
  });

  test("submits with the sealed certificate and extracts the transfer header answer", async () => {
    const { app, eric } = mockApp({
      code: ERIC.ERIC_TRANSFER_ERR_XML_THEADER,
      codeName: "ERIC_TRANSFER_ERR_XML_THEADER",
      ok: false,
      serverantwort: "<Elster>raw-server-answer</Elster>",
      rueckgabe: "<raw-rueckgabe/>",
      telenummer: "T1",
      pdf: new TextEncoder().encode("%PDF-"),
    });
    const { pfxEncBase64 } = await sealed(app);
    const response = await app.handle(
      request("/submit", { xml, datenartVersion, pfxEncBase64, pin, userId, fussText: "Tax Tracker" }),
    );
    const text = await response.text();
    expect(response.status).toBe(200);
    expectNoSecrets(text);
    expect(text).not.toContain("raw-server-answer");
    expect(text).not.toContain("raw-rueckgabe");
    expect(JSON.parse(text)).toEqual({
      code: ERIC.ERIC_TRANSFER_ERR_XML_THEADER,
      codeName: "ERIC_TRANSFER_ERR_XML_THEADER",
      valid: false,
      fehler: [],
      hinweise: [],
      telenummer: "T1",
      transferticket: "et0123456789",
      returncodeTH: "601015001",
      pdfBase64: "JVBERi0=",
    });
    expect(eric.getErrormessagesFromXMLAnswer).toHaveBeenCalledWith("<Elster>raw-server-answer</Elster>");
    const [submittedXml, submittedVersion, flags, options] = eric.bearbeiteVorgang.mock.calls[0]! as [
      string,
      string,
      number,
      { druck: object; crypto: { pfx: Uint8Array; pin: string } },
    ];
    expect([submittedXml, submittedVersion, flags]).toEqual([
      xml,
      datenartVersion,
      Flag.VALIDIERE | Flag.SENDE | Flag.DRUCKE,
    ]);
    expect(options.druck).toEqual({ vorschau: false, fussText: "Tax Tracker" });
    expect(options.crypto.pin).toBe(pin);
    expect(options.crypto.pfx.length).toBe(pfx.length);
    expect(options.crypto.pfx.every((byte) => byte === 0)).toBe(true);
  });

  test.each([
    { code: ERIC.ERIC_OK, fehler: noMessages, valid: true },
    { code: ERIC.ERIC_GLOBAL_HINWEISE, fehler: noMessages, valid: true },
    { code: ERIC.ERIC_GLOBAL_PRUEF_FEHLER, fehler: errors, valid: false },
  ])("derives submission validity without a server answer %#", async ({ code, fehler, valid }) => {
    const { app, eric } = mockApp({ code, codeName: codeName(code), fehler, serverantwort: "" });
    const { pfxEncBase64 } = await sealed(app);
    const response = await app.handle(request("/submit", { xml, datenartVersion, pfxEncBase64, pin, userId }));
    expect(await response.json()).toEqual({ code, codeName: codeName(code), valid, fehler, hinweise: [] });
    expect(eric.getErrormessagesFromXMLAnswer).not.toHaveBeenCalled();
    expect(eric.bearbeiteVorgang.mock.calls[0]![3]).toMatchObject({ druck: { vorschau: false } });
  });

  test("omits transfer header details ERiC could not extract", async () => {
    const { app, eric } = mockApp({ serverantwort: "<Elster/>" });
    eric.getErrormessagesFromXMLAnswer.mockImplementation(() => ({
      code: ERIC.ERIC_GLOBAL_UNKNOWN,
      transferticket: "partial",
      returncodeTH: "",
      fehlertextTH: "",
      ndhXml: "",
    }));
    const { pfxEncBase64 } = await sealed(app);
    const response = await app.handle(request("/submit", { xml, datenartVersion, pfxEncBase64, pin, userId }));
    expect(await response.json()).toEqual({ code: 0, codeName: "ERIC_OK", valid: true, fehler: [], hinweise: [] });
  });

  test.each([
    ["another user", (pfxEncBase64: string) => ({ pfxEncBase64, userId: "user-2" })],
    [
      "tampered data",
      (pfxEncBase64: string) => {
        const tampered = Buffer.from(pfxEncBase64, "base64");
        tampered[tampered.length - 1]! ^= 1;
        return { pfxEncBase64: tampered.toString("base64"), userId };
      },
    ],
    ["foreign data", () => ({ pfxEncBase64: seal.pfxBase64, userId })],
  ])("rejects certificates sealed for %s", async (_name, sealedInput) => {
    const { app, run } = mockApp();
    const { pfxEncBase64 } = await sealed(app);
    run.mockClear();
    const response = await app.handle(request("/submit", { xml, datenartVersion, pin, ...sealedInput(pfxEncBase64) }));
    const text = await response.text();
    expect(response.status).toBe(422);
    expect(JSON.parse(text)).toEqual({ error: "Invalid certificate or PIN" });
    expectNoSecrets(text);
    expect(run).not.toHaveBeenCalled();
  });

  test("maps a wrong PIN during submission to 422 and wipes the plaintext", async () => {
    const { app, eric } = mockApp();
    eric.bearbeiteVorgang.mockImplementation(() => {
      throw new EricError(ERIC.ERIC_CRYPT_E_PIN_WRONG, "EricZertifikatOeffnenAusBytes", pin);
    });
    const { pfxEncBase64 } = await sealed(app);
    const response = await app.handle(request("/submit", { xml, datenartVersion, pfxEncBase64, pin, userId }));
    const text = await response.text();
    expect(response.status).toBe(422);
    expectNoSecrets(text);
    const options = eric.bearbeiteVorgang.mock.calls[0]![3] as unknown as { crypto: { pfx: Uint8Array } };
    expect(options.crypto.pfx.every((byte) => byte === 0)).toBe(true);
  });
});
