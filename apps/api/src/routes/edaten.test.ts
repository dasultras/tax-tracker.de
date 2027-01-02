import { afterAll, afterEach, beforeAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import type { BelegAbrufResponse } from "@tax-tracker/shared/contracts/eric";
import type { Profile } from "@tax-tracker/shared/contracts/profile";
import { documents, submissions } from "@tax-tracker/shared/db/schema";
import { createSession, insertCertificate, pin, request, sealed, useTestDatabase } from "../test-support";
import { database } from "../db";
import { createEntry, listEntries, updateEntry } from "../services/entries";
import { acknowledgeEricNotice } from "../services/eric-notice";
import { setEricFetcher } from "../services/eric";
import { saveProfile } from "../services/profile";
import { getTaxYear, patchTaxYearAngaben } from "../services/tax-years";

useTestDatabase();

const year = "/api/v1/years/2025";
const idnr = "86095742719";
const profile: Profile = {
  person: { idnr, name: "Muster", vorname: "Kim", geburtsdatum: "1991-03-12" },
  adressen: [{ id: "home", strasse: "Musterallee", hausnr: "642", plz: "46535", ort: "Dinslaken" }],
  bufa: "5101",
  bank: { keine: true },
  religion: [],
  staetten: [],
};
const { ERIC_HERSTELLER_ID } = process.env;
let userId: string;
let cookie: string;
let certificateId: string;

beforeAll(async () => {
  const session = await createSession("alice@tax-tracker.local", "Alice");
  userId = session.user.id;
  cookie = session.cookie;
});

beforeEach(() => {
  process.env.ERIC_HERSTELLER_ID = "12345";
  acknowledgeEricNotice(userId);
  saveProfile(userId, profile);
  certificateId = insertCertificate(userId).id;
});

afterEach(() => mock.restore());

afterAll(() => {
  setEricFetcher(fetch);
  if (ERIC_HERSTELLER_ID === undefined) delete process.env.ERIC_HERSTELLER_ID;
  else process.env.ERIC_HERSTELLER_ID = ERIC_HERSTELLER_ID;
});

function post(path: string, body: object, headers: Record<string, string> = { cookie }) {
  return request(path, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const preview = (overrides: object = {}) => post(`${year}/edaten`, { certificateId, pin, ...overrides });
const activate = () => post("/api/v1/edaten/freischaltung", { certificateId, pin });

function mockEric(reply: object) {
  const requests: { path: string; body: unknown }[] = [];
  setEricFetcher(async (incoming) => {
    requests.push({ path: new URL(incoming.url).pathname, body: await incoming.json() });
    return Response.json(reply);
  });
  return requests;
}

const lstbXml = (brutto: string, arbeitgeber = "Beispiel GmbH") =>
  `<VaSt_LStB><ArbGName>${arbeitgeber}</ArbGName><Allgemein><IdNr>${idnr}</IdNr></Allgemein>` +
  "<Besteuerungsmerkmal><ELStAM><Steuerklasse><Klasse>1</Klasse></Steuerklasse></ELStAM></Besteuerungsmerkmal>" +
  `<Besteuerungsgrund><BruttoArbLohn>${brutto}</BruttoArbLohn><Kammerbeitrag>12.00</Kammerbeitrag></Besteuerungsgrund></VaSt_LStB>`;
const lerslXml = `<VaSt_LErsL><LeistungsEmpfaenger><IdNr>${idnr}</IdNr></LeistungsEmpfaenger><Leistung><Betrag>500.00</Betrag><Art>Krankengeld</Art></Leistung></VaSt_LErsL>`;
const abruf = (...belege: Extract<BelegAbrufResponse, { status: "ok" }>["belege"]) => ({ status: "ok", belege });
const lstb = (id: string, xml: string | null = lstbXml("50000.00")) => ({ id, belegart: "VaSt_LStB", xml });

const vl = (id: string, person: string, jahr: string) => ({
  id,
  belegart: "VaSt_VWL",
  xml: `<VaSt_VWL><Meldejahr>${jahr}</Meldejahr><BetroffenePerson><IdNr>${person}</IdNr></BetroffenePerson></VaSt_VWL>`,
});

type Vorschau = {
  vorhandeneIds: string[];
  belege: {
    id: string;
    titel: string;
    status: string;
    entry: { kind: string; payload: object } | null;
    vorhanden: { id: string; updatedAt: string }[];
  }[];
};
let vorhandeneIds: string[];
async function vorschau(...belege: Parameters<typeof abruf>) {
  mockEric(abruf(...belege));
  const response = await preview();
  expect(response.status).toBe(200);
  const body = (await response.json()) as Vorschau;
  ({ vorhandeneIds } = body);
  return body.belege;
}
const importieren = (...belege: object[]) => post(`${year}/edaten/import`, { vorhandeneIds, belege });
const auswahl = ({ id, titel, entry }: Vorschau["belege"][number], ersetzt?: { id: string; updatedAt: string }) => ({
  id,
  titel,
  entry,
  ...(ersetzt ? { ersetzt: { id: ersetzt.id, updatedAt: ersetzt.updatedAt } } : {}),
});
const manual = (brutto_cent: number) =>
  ({
    kind: "lstb",
    titel: "Meine Lohnsteuerbescheinigung",
    herkunft: "nutzer",
    via: "web",
    payload: {
      arbeitgeber_label: "Beispiel",
      steuerklasse: 1,
      brutto_cent,
      lohnsteuer_cent: 0,
      soli_cent: 0,
      kist_cent: 0,
      rv_an_cent: 0,
      rv_ag_cent: 0,
      kv_an_cent: 0,
      pv_an_cent: 0,
      av_an_cent: 0,
    },
  }) as const satisfies Entry;

test("suggests the savings allowance only for a matching VL certificate in the preview", async () => {
  const own = vl("a", idnr, "2025");
  const [match, ...others] = await vorschau(
    own,
    vl("b", "other", "2025"),
    vl("c", idnr, "2024"),
    vl("d", idnr, ""),
    { ...own, id: "e", xml: "<VaSt_VWL/>" },
    { ...own, id: "f", xml: own.xml.replace("</Meldejahr>", "</Meldejahr><Meldejahr>2024</Meldejahr>") },
  );
  expect(match).toMatchObject({ status: "nicht_uebernehmbar", entry: null, sparzulagePruefen: true });
  expect(JSON.stringify(match)).not.toContain(idnr);
  for (const other of others) expect(other).not.toHaveProperty("sparzulagePruefen");
  await expect(getTaxYear(userId, 2025)).rejects.toMatchObject({ status: 404 });
});

test.each([false, true])("hides the VL hint after spar_zulage=%p", async (spar_zulage) => {
  patchTaxYearAngaben(userId, 2025, { antraege: { spar_zulage } });
  expect((await vorschau(vl("a", idnr, "2025")))[0]).not.toHaveProperty("sparzulagePruefen");
});

test("previews receipts for the profile's IdNr without creating the year or exposing raw data", async () => {
  const requests = mockEric(
    abruf(
      lstb("a"),
      { id: "b", belegart: "VaSt_LErsL", xml: lerslXml },
      { id: "c", belegart: "VaSt_Pers1", xml: `<VaSt_Pers1><IdNr>${idnr}</IdNr></VaSt_Pers1>` },
      lstb("d", null),
      lstb("e", "<broken"),
      lstb("f", lstbXml("1.00", "Firma \u{1F600}")),
    ),
  );
  const logs = spyOn(console, "log").mockImplementation(() => {});
  const response = await preview();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const text = await response.text();
  for (const secret of [idnr, "Krankengeld", "VaSt_", pin]) {
    expect(text).not.toContain(secret);
    expect(JSON.stringify(logs.mock.calls)).not.toContain(secret);
  }
  const { belege, ...rest } = JSON.parse(text) as Vorschau;
  expect(rest as object).toEqual({ status: "vorschau", vorhandeneIds: [] });
  expect(belege.map(({ id, titel, status }) => [id, titel, status])).toEqual([
    ["a", "Lohnsteuerbescheinigung", "neu"],
    ["b", "Lohnersatzleistung", "neu"],
    ["c", "Stammdaten", "nicht_uebernehmbar"],
    ["d", "Lohnsteuerbescheinigung", "nicht_uebernehmbar"],
    ["e", "Lohnsteuerbescheinigung", "nicht_uebernehmbar"],
    ["f", "Lohnsteuerbescheinigung", "nicht_uebernehmbar"],
  ]);
  expect(belege[0]).toMatchObject({
    entry: { kind: "lstb", payload: { arbeitgeber_label: "Beispiel GmbH", brutto_cent: 5_000_000 } },
    nichtUebernommen: [{ label: "Kammerbeitrag", cent: 1_200 }],
    vorhanden: [],
  });
  expect(requests).toEqual([
    {
      path: "/belege/abrufen",
      body: {
        herstellerId: "12345",
        test: false,
        pfxEncBase64: sealed.toString("base64"),
        pin,
        userId,
        idnr,
        jahr: 2025,
      },
    },
  ]);
  await expect(getTaxYear(userId, 2025)).rejects.toMatchObject({ status: 404 });
});

const abgelehnt = (...returncodes: string[]) => ({ status: "fehler", code: 610101292, returncodes });

test.each(["371015220", "080070316"])("asks for the activation on %s instead of failing", async (returncode) => {
  mockEric(abgelehnt(returncode));
  const response = await preview();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "nicht_freigeschaltet" });
});

test.each([
  [abgelehnt("081005223"), 422, "Steuer-ID registriert"],
  [abgelehnt("371015218"), 422, "passt nicht zur Steuer-ID"],
  [abgelehnt("080070313"), 422, "passt nicht zur Steuer-ID"],
  [abgelehnt("080003101"), 502, "Rückgabecode 080003101"],
  [abgelehnt(), 502, "ERiC-Code 610101292"],
])("explains a rejected retrieval %#", async (reply, status, message) => {
  mockEric(reply);
  const logs = spyOn(console, "log").mockImplementation(() => {});
  const response = await preview();
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ message: expect.stringContaining(message) });
  expect(JSON.stringify(logs.mock.calls)).toContain("edaten_failed");
});

test.each([{ status: "ok" }, ...["371015224", "371015223", "080070322", "080070320"].map((code) => abgelehnt(code))])(
  "activates the retrieval and accepts an existing permission %#",
  async (reply) => {
    certificateId = insertCertificate(userId, { test: true }).id;
    const requests = mockEric(reply);
    const response = await activate();
    expect(response.status).toBe(204);
    expect(requests).toEqual([
      {
        path: "/belege/freischalten",
        body: { herstellerId: "12345", test: true, pfxEncBase64: sealed.toString("base64"), pin, userId },
      },
    ]);
  },
);

test("reports a rejected activation", async () => {
  mockEric(abgelehnt("081005223"));
  expect((await activate()).status).toBe(422);
});

test("rejects unusable requests before calling ELSTER", async () => {
  const requests = mockEric(abruf());
  expect((await post(`${year}/edaten`, { certificateId, pin }, {})).status).toBe(401);
  expect((await post("/api/v1/edaten/freischaltung", { certificateId, pin }, {})).status).toBe(401);
  const { kind, titel, payload } = manual(1);
  const belege = [{ id: "a", titel, entry: { kind, payload } }];
  expect((await post(`${year}/edaten/import`, { vorhandeneIds: [], belege }, {})).status).toBe(401);
  expect((await post("/api/v1/years/2027/edaten", { certificateId, pin })).status).toBe(422);
  expect((await preview({ certificateId: "missing" })).status).toBe(404);
  const expired = insertCertificate(userId, { validUntil: "20200101000000Z" });
  expect((await preview({ certificateId: expired.id })).status).toBe(422);
  const invalidPin = await preview({ pin: "pinü-geheim" });
  expect(invalidPin.status).toBe(422);
  expect(await invalidPin.text()).not.toContain("pinü-geheim");

  const { idnr: _idnr, ...person } = profile.person;
  saveProfile(userId, { ...profile, person });
  const withoutIdnr = await preview();
  expect(withoutIdnr.status).toBe(422);
  expect(await withoutIdnr.json()).toEqual({ message: expect.stringContaining("Steuer-ID") });
  saveProfile(userId, profile);

  delete process.env.ERIC_HERSTELLER_ID;
  expect((await preview()).status).toBe(503);
  process.env.ERIC_HERSTELLER_ID = "12345";

  database.$client.run("update eric_notice_acknowledgements set version = 'previous' where user_id = ?", [userId]);
  expect((await preview()).status).toBe(403);
  expect((await activate()).status).toBe(403);
  expect(requests).toEqual([]);
});

function submitYear(taxYearId: string) {
  database
    .insert(submissions)
    .values({
      taxYearId,
      mode: "sende",
      datenart: "ESt_2025",
      eingabenSha256: "a".repeat(64),
      ticket: "ticket",
      ericCode: 0,
      meldungen: [],
    })
    .run();
}

test("leaves a transmitted year alone", async () => {
  const [beleg] = await vorschau(lstb("a"));
  submitYear(createEntry(userId, 2025, manual(1)).taxYearId);
  const requests = mockEric(abruf());
  expect((await preview()).status).toBe(409);
  expect((await importieren(auswahl(beleg!))).status).toBe(409);
  expect(requests).toEqual([]);
});

test("prompts for church tax refunds in the web declaration after importing withholding", async () => {
  const xml = lstbXml("50000.00").replace("<Kammerbeitrag>", "<ArbnKiSteuer>450.00</ArbnKiSteuer><Kammerbeitrag>");
  const [wages] = await vorschau(lstb("wages", xml));
  expect((await importieren(auswahl(wages!))).status).toBe(204);
  const response = await request(`${year}/validation`, { headers: { cookie } });
  expect(await response.json()).toHaveProperty(
    "serverMeldungen.hinweise",
    expect.arrayContaining([
      expect.objectContaining({ code: "sa-kirchensteuer-erstattung", text: expect.stringMatching(/2025.*Bescheid/) }),
    ]),
  );
});

test("imports new receipts once and recognises them later", async () => {
  const [a, b] = await vorschau(lstb("a"), { id: "b", belegart: "VaSt_LErsL", xml: lerslXml });
  expect((await importieren(auswahl(a!), auswahl(b!))).status).toBe(204);
  expect((await importieren(auswahl(a!), auswahl(b!))).status).toBe(204);
  const imported = listEntries(userId, 2025);
  expect(imported).toHaveLength(2);
  expect(imported.find(({ kind }) => kind === "lstb")).toMatchObject({
    titel: "Lohnsteuerbescheinigung",
    herkunft: "edaten",
    via: "web",
    payload: { brutto_cent: 5_000_000 },
  });

  const again = await vorschau(lstb("a"), lstb("second"), lstb("a2"));
  expect(again.map(({ status }) => status)).toEqual(["gleich", "neu", "neu"]);
  const [changed, corrected] = await vorschau(lstb("a", lstbXml("51000.00")), lstb("a2"));
  expect(changed).toMatchObject({ status: "abweichend", vorhanden: [{ kind: "lstb" }] });
  expect(corrected!.status).toBe("neu");
  expect((await importieren(auswahl(changed!))).status).toBe(409);
  expect((await importieren(auswahl(changed!, changed!.vorhanden[0]))).status).toBe(204);
  expect(listEntries(userId, 2025, { kind: "lstb" })).toMatchObject([{ payload: { brutto_cent: 5_100_000 } }]);

  const [replacement] = await vorschau(lstb("new-id"));
  expect(replacement).toMatchObject({ status: "abweichend", vorhanden: [{ kind: "lstb" }] });
});

test("recognises identical unknown labels without matching different wages by them", async () => {
  const unknown = lstb("a", lstbXml("10.00", "Arbeitgeber"));
  const [item] = await vorschau(unknown);
  expect((await importieren(auswahl(item!))).status).toBe(204);
  expect((await vorschau(unknown))[0]!.status).toBe("gleich");
  expect((await vorschau(lstb("b", lstbXml("11.00", "Arbeitgeber"))))[0]!.status).toBe("unklar");
});

test("reserves equal wages before matching the closest gross wage for the same employer", async () => {
  const close = createEntry(userId, 2025, manual(900));
  const exact = createEntry(userId, 2025, manual(1_000));
  createEntry(userId, 2025, manual(100));
  const [changed, equal] = await vorschau(lstb("a", lstbXml("10.10", "Beispiel AG")), lstb("b", lstbXml("10.00")));
  expect(changed).toMatchObject({ status: "abweichend", vorhanden: [{ id: close.id }] });
  expect(equal).toMatchObject({ status: "gleich", vorhanden: [{ id: exact.id }] });
});

test("keeps all unresolved candidates in amount order without consuming them", async () => {
  const near = createEntry(userId, 2025, manual(900));
  const a = lstb("a", lstbXml("10.00", "Nordstern"));
  const b = lstb("b", lstbXml("11.00", "Nordlicht"));
  for (const item of await vorschau(a, b))
    expect(item).toMatchObject({ status: "unklar", vorhanden: [{ id: near.id }] });
  const far = createEntry(userId, 2025, manual(100));
  const [item] = await vorschau(a);
  expect(item).toMatchObject({ status: "unklar", vorhanden: [{ id: near.id }, { id: far.id }] });
});

test("does not break equally close wage matches by retrieval order", async () => {
  createEntry(userId, 2025, manual(100));
  const items = await vorschau(lstb("a", lstbXml("0.90")), lstb("b", lstbXml("1.10")));
  expect(items.map(({ status }) => status)).toEqual(["unklar", "unklar"]);
});

test("only pairs different insurance contributions when unique across the full year and retrieval", async () => {
  const insurance = {
    kind: "vor.kv_meldung",
    titel: "Kasse",
    herkunft: "nutzer",
    via: "web",
    payload: { kv_basis_cent: 100, pv_cent: 0, wahl_cent: 50 },
  } as const;
  const own = createEntry(userId, 2025, insurance);
  const a = {
    id: "a",
    belegart: "VaSt_KRV",
    xml:
      `<VaSt_KRV><BetroffenerFall><BetroffenePerson><NatPerson><IdNr>${idnr}</IdNr></NatPerson>` +
      "<WeiterePerson><NNPers><Firmenname>Kasse</Firmenname></NNPers></WeiterePerson></BetroffenePerson></BetroffenerFall>" +
      "<Vertragsdaten><Beitragsdaten><BetragArt>02</BetragArt><MerkmalBeitragArt>1</MerkmalBeitragArt><Betrag>2.00</Betrag></Beitragsdaten></Vertragsdaten></VaSt_KRV>",
  };
  const b = { ...a, id: "b", xml: a.xml.replace("2.00", "3.00") };
  expect((await vorschau(a))[0]).toMatchObject({ status: "abweichend", vorhanden: [{ id: own.id }] });
  expect((await vorschau(a, b)).map(({ status }) => status)).toEqual(["unklar", "unklar"]);
  expect((await vorschau(a, { ...b, xml: null }))[0]!.status).toBe("unklar");
  createEntry(userId, 2025, { ...insurance, payload: { kv_basis_cent: 300, pv_cent: 0 } });
  expect((await vorschau(a, b)).map(({ status }) => status)).toEqual(["unklar", "gleich"]);
  const [changed] = await vorschau(a);
  const selection = auswahl(
    changed!,
    changed!.vorhanden.find((row) => row.id === own.id),
  );
  expect((await importieren(selection)).status).toBe(204);
  expect((await importieren(selection)).status).toBe(204);
  expect(listEntries(userId, 2025).find((row) => row.id === own.id)?.payload).toMatchObject({
    wahl_cent: 50,
    kv_basis_cent: 200,
  });
  expect((await vorschau(a))[0]!.status).toBe("gleich");
});

test("replaces a manual entry and keeps its document, or adds the receipt next to it", async () => {
  const documentId = database
    .insert(documents)
    .values({
      userId,
      filename: "lstb.pdf",
      mime: "application/pdf",
      size: 1,
      sha256: "b".repeat(64),
      klasse: "B",
      via: "web",
      storageKey: crypto.randomUUID(),
    })
    .returning()
    .get().id;
  const existing = createEntry(userId, 2025, { ...manual(100), documentId });
  const [a, b] = await vorschau(lstb("a"), lstb("b", lstbXml("10.00", "Nordstern")));
  expect(a).toMatchObject({ status: "abweichend", vorhanden: [{ id: existing.id, amountCent: 100 }] });

  expect((await importieren(auswahl(a!, a!.vorhanden[0]), auswahl(b!))).status).toBe(204);
  const rows = listEntries(userId, 2025);
  expect(rows).toHaveLength(2);
  expect(rows.find(({ id }) => id === existing.id)).toMatchObject({
    titel: existing.titel,
    herkunft: "edaten",
    documentId,
    payload: { brutto_cent: 5_000_000 },
  });
});

test("changes nothing when one of the choices is outdated", async () => {
  createEntry(userId, 2025, manual(100));
  const [a, b] = await vorschau(lstb("a"), lstb("b"));
  const [vorhanden] = a!.vorhanden;
  const lohnersatz = createEntry(userId, 2025, {
    kind: "est1a.lohnersatz",
    titel: "Elterngeld",
    herkunft: "nutzer",
    via: "web",
    payload: { betrag_cent: 1, ausland: false },
  });
  const before = listEntries(userId, 2025);
  const outdated = await Promise.all(
    [
      { ...vorhanden!, updatedAt: "2020-01-01T00:00:00.000Z" },
      { id: lohnersatz.id, updatedAt: lohnersatz.updatedAt },
    ].map((ersetzt) => importieren(auswahl(b!), auswahl(a!, ersetzt))),
  );
  expect(outdated.map(({ status }) => status)).toEqual([409, 409]);
  expect((await importieren(auswahl(a!, vorhanden), auswahl(b!, vorhanden))).status).toBe(409);
  expect((await importieren(auswahl(a!, { ...vorhanden!, id: "missing" }))).status).toBe(404);
  expect((await importieren({ ...auswahl(a!), entry: { kind: "lstb", payload: { brutto_cent: 1 } } })).status).toBe(
    422,
  );
  expect((await importieren({ ...auswahl(a!), entry: { kind: "offen", payload: {} } })).status).toBe(422);
  expect(listEntries(userId, 2025)).toEqual(before);
});

test("rejects a preview that misses an entry added in the meantime", async () => {
  createEntry(userId, 2025, manual(1));
  const [a] = await vorschau(lstb("a"));
  createEntry(userId, 2025, manual(5_000_000));
  const before = listEntries(userId, 2025);
  expect((await importieren(auswahl(a!))).status).toBe(409);
  expect((await importieren(auswahl(a!, a!.vorhanden[0]))).status).toBe(409);
  expect(listEntries(userId, 2025)).toEqual(before);
});

test("keeps the idempotency key of a replaced entry", async () => {
  const input = { ...manual(5_000_000), idempotencyKey: "edaten:a" };
  createEntry(userId, 2025, input);
  const [a] = await vorschau(lstb("a"));
  expect(a!.status).toBe("gleich");
  expect((await importieren(auswahl(a!, a!.vorhanden[0]))).status).toBe(204);
  expect(() => createEntry(userId, 2025, input)).toThrow("Idempotenzschlüssel");
  expect(listEntries(userId, 2025)).toHaveLength(1);
});

test("offers a receipt again once its entry became a different kind", async () => {
  const [a] = await vorschau(lstb("a"));
  await importieren(auswahl(a!));
  const [entry] = listEntries(userId, 2025);
  updateEntry(userId, 2025, entry!.id, {
    kind: "offen",
    titel: "Unklar",
    herkunft: "nutzer",
    via: "web",
    payload: {},
  });
  const [again] = await vorschau(lstb("a"));
  expect(again!.status).toBe("neu");
  expect((await importieren(auswahl(again!))).status).toBe(204);
  expect(listEntries(userId, 2025).map(({ kind }) => kind)).toEqual(expect.arrayContaining(["offen", "lstb"]));
});

test("keeps the ELSTER origin only while the values are unchanged", async () => {
  const [a] = await vorschau(lstb("a"));
  await importieren(auswahl(a!));
  const put = async (changes: object) => {
    const [entry] = listEntries(userId, 2025);
    const { kind, titel, payload, herkunft, via } = entry!;
    const response = await request(`${year}/entries/${entry!.id}`, {
      method: "PUT",
      headers: { cookie, "content-type": "application/json", "x-expected-updated-at": entry!.updatedAt },
      body: JSON.stringify({ kind, titel, payload, herkunft, via, ...changes }),
    });
    expect(response.status).toBe(200);
    return ((await response.json()) as Entry).herkunft;
  };
  expect(await put({ titel: "Umbenannt" })).toBe("edaten");
  expect(await put({ payload: manual(1).payload })).toBe("nutzer");
  expect(await put({ herkunft: "edaten" })).toBe("nutzer");
  expect(createEntry(userId, 2025, { ...manual(2), herkunft: "edaten" }).herkunft).toBe("nutzer");
});
