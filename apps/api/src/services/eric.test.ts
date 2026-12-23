import { afterEach, expect, test } from "bun:test";
import {
  checkValue,
  listFinanzaemter,
  listLandnummern,
  makeStnr13,
  sealCertificate,
  setEricFetcher,
  submitXml,
  validateXml,
} from "./eric";
import { TaxYearError } from "./tax-years";

const xml = { xml: "<Elster/>", datenartVersion: "ESt_2025" };
const certificate = { pin: "123456", userId: "user-1" };
const submit = () => submitXml({ ...xml, ...certificate, pfxEncBase64: "AAAA" });
const seal = () => sealCertificate({ ...certificate, pfxBase64: "AAAA" });
const validate = () => validateXml({ ...xml, preview: false, pruefeHinweise: true });
const accepted = { code: 0, fehler: [], hinweise: [] };

afterEach(() => setEricFetcher(fetch));

test("drops private transfer fields and invalid tokens without losing an accepted submission", async () => {
  setEricFetcher(async () =>
    Response.json({
      ...accepted,
      ndhXml: "<Ordnungsbegriff/>",
      fehlertextTH: "private",
      extra: "private",
      telenummer: "T_1",
      transferticket: "x".repeat(65),
      returncodeTH: 123,
    }),
  );
  const result = await submit();
  expect(result).toEqual({
    ...accepted,
    pdfBase64: undefined,
    telenummer: undefined,
    transferticket: undefined,
    returncodeTH: undefined,
  });
});

test("keeps valid transfer tokens up to 64 characters", async () => {
  const tokens = { telenummer: "T-1", transferticket: "x".repeat(64), returncodeTH: "0" };
  setEricFetcher(async () => Response.json({ ...accepted, ...tokens }));
  expect(await submit()).toMatchObject(tokens);
});

test("accepts negative codes only for validation", async () => {
  setEricFetcher(async () => Response.json({ ...accepted, code: -1 }));
  expect((await validate()).code).toBe(-1);
  await expect(submit()).rejects.toMatchObject({ status: 502 });
});

for (const call of [submit, seal]) {
  test.each([
    [422, "Invalid request", 422],
    [422, "Invalid certificate or PIN", 422],
    [422, "Unsupported certificate", 422],
    [422, "Certificate expired", 422],
    [503, "Certificate storage is not configured", 503],
    [503, "Invalid request", 502],
    [422, "private", 502],
    [500, "Certificate expired", 502],
    [200, "private", 502],
  ] as const)(`${call.name} maps HTTP %d (%s) to %d without exposing details`, async (status, error, expected) => {
    setEricFetcher(async () => Response.json({ error }, { status }));
    const failure = await call().catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(TaxYearError);
    expect(failure).toMatchObject({ status: expected });
    expect(String(failure)).not.toContain("private");
  });

  test(`${call.name} maps network failures and malformed JSON to 502`, async () => {
    setEricFetcher(async () => {
      throw new Error("private");
    });
    await expect(call()).rejects.toMatchObject({ status: 502 });
    setEricFetcher(async () => new Response("private"));
    await expect(call()).rejects.toMatchObject({ status: 502 });
  });
}

test("rejects malformed responses with a plain error without response values", async () => {
  setEricFetcher(async () => Response.json({ ...accepted, fehler: [{ art: "private", text: "private" }], ok: true }));
  for (const call of [
    validate,
    listLandnummern,
    () => listFinanzaemter("51"),
    () => makeStnr13({ steuernummerBescheid: "123", landesNr: "51", bufaNr: "5101" }),
  ]) {
    await expect(call()).rejects.toEqual(new Error("Unexpected ERiC service response"));
  }
  setEricFetcher(async () => Response.json({ ok: "private" }));
  await expect(checkValue("iban", "value")).rejects.toEqual(new Error("Unexpected ERiC service response"));
});
