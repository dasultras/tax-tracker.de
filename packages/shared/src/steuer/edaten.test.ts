import { describe, expect, test } from "bun:test";
import { EntrySchema } from "../contracts/entry";
import { findNodes, findText, parseXml } from "../xml";
import {
  belegTitel,
  buildBelegAbholung,
  buildBelegAnfrage,
  buildBelegFreischaltung,
  mapBeleg,
  sameEmployer,
  differingKeys,
} from "./edaten";

const idnr = "86095742719";
const request = { herstellerId: "12345", test: false };

const testmerker = (xml: string) => findText(parseXml(xml), "TransferHeader/Testmerker");

describe("Belegabruf requests", () => {
  test("asks for all receipts of one year", () => {
    const xml = parseXml(buildBelegAnfrage({ ...request, idnr, jahr: 2025 }));
    expect(findText(xml, "TransferHeader/Verfahren")).toBe("ElsterDatenabholung");
    expect(findText(xml, "TransferHeader/DatenArt")).toBe("ElsterVaStDaten");
    expect(findText(xml, "TransferHeader/HerstellerID")).toBe("12345");
    expect(findNodes(xml, "TransferHeader/Testmerker")).toEqual([]);
    expect(findText(xml, "DatenTeil/Nutzdatenblock/NutzdatenHeader/Empfaenger")).toBe("CS");
    const [abholung] = findNodes(xml, "DatenTeil/Nutzdatenblock/Nutzdaten/Datenabholung");
    expect(abholung?.attributes.version).toBe("32");
    expect(abholung?.children).toEqual([
      { name: "Anfrage", attributes: { idnr, veranlagungsjahr: "2025" }, children: [], text: "" },
    ]);
  });

  test("fetches each receipt in its own block with a unique ticket", () => {
    const xml = parseXml(buildBelegAbholung({ ...request, idnr, jahr: 2024, ids: ["vb30", 'vb"31'] }));
    expect(findNodes(xml, "DatenTeil/Nutzdatenblock/NutzdatenHeader/NutzdatenTicket").map(({ text }) => text)).toEqual([
      "1",
      "2",
    ]);
    expect(
      findNodes(xml, "DatenTeil/Nutzdatenblock/Nutzdaten/Datenabholung/Abholung").map(({ attributes }) => attributes),
    ).toEqual([
      { id: "vb30", idnr, veranlagungsjahr: "2024" },
      { id: 'vb"31', idnr, veranlagungsjahr: "2024" },
    ]);
  });

  test("activates the retrieval for the certificate owner", () => {
    const xml = parseXml(buildBelegFreischaltung(request));
    expect(findText(xml, "TransferHeader/Verfahren")).toBe("ElsterBRM");
    expect(findText(xml, "TransferHeader/DatenArt")).toBe("SpezRechtTeilnahme");
    expect(findNodes(xml, "DatenTeil/Nutzdatenblock/Nutzdaten/SpezRechtTeilnahme")).toEqual([
      {
        name: "SpezRechtTeilnahme",
        attributes: { version: "1" },
        children: [{ name: "Recht", attributes: {}, children: [], text: "AbrufEBelege" }],
        text: "",
      },
    ]);
  });

  test("marks test requests", () => {
    expect(testmerker(buildBelegAnfrage({ ...request, test: true, idnr, jahr: 2025 }))).toBe("700000004");
    expect(testmerker(buildBelegAbholung({ ...request, test: true, idnr, jahr: 2025, ids: ["a"] }))).toBe("700000004");
    expect(testmerker(buildBelegFreischaltung({ ...request, test: true }))).toBe("370000001");
  });

  test.each(["99999", "74931", "1234"])("rejects Hersteller-ID %p", (herstellerId) => {
    expect(() => buildBelegAnfrage({ herstellerId, test: true, idnr, jahr: 2025 })).toThrow("Hersteller-ID");
    expect(() => buildBelegFreischaltung({ herstellerId, test: true })).toThrow("Hersteller-ID");
  });
});

function draft(xml: string) {
  const beleg = mapBeleg(xml, idnr);
  if (!beleg.entry) throw new Error(beleg.grund ?? "expected an entry");
  expect(
    EntrySchema.safeParse({ ...beleg.entry, titel: beleg.titel, herkunft: "edaten", via: "test" }).error,
  ).toBeUndefined();
  return { ...beleg, entry: beleg.entry };
}

function grund(xml: string) {
  const beleg = mapBeleg(xml, idnr);
  if (beleg.entry) throw new Error("expected no entry");
  return beleg.grund;
}

const lstb = (grundlagen: string, klassen = ["1"], person = idnr) =>
  `<?xml version="1.0" encoding="ISO-8859-15"?><VaSt_LStB xmlns="http://finkonsens.de/elster/elstervast/vastlstb/v202501" version="202501">` +
  `<ArbGName>Müller &amp; Söhne GmbH</ArbGName><Eingangsdatum>28.02.2026 10:00:00</Eingangsdatum>` +
  `<Allgemein><IdNr>${person}</IdNr><Name>Muster</Name></Allgemein><Dauer><Jahr>2025</Jahr></Dauer><Besteuerungsmerkmal>` +
  klassen.map((klasse) => `<ELStAM><Steuerklasse><Klasse>${klasse}</Klasse></Steuerklasse></ELStAM>`).join("") +
  `</Besteuerungsmerkmal><Besteuerungsgrund>${grundlagen}</Besteuerungsgrund></VaSt_LStB>`;

test.each([
  ["Nordlicht", "NORDLICHT Handel GmbH", true],
  ["Müller-Söhne GmbH & Co. KG", "Müller Söhne AG", true],
  ["Verein e. V.", "Verein GbR", true],
  ["Nordlicht", "Nordstern", false],
  ["Nord", "Nordlicht", false],
  ["Nordlicht Handel", "Nordlicht Technik", false],
  ["GmbH", "AG", false],
  ["Arbeitgeber", "Arbeitgeber Nordlicht", false],
  ["...", "Nordlicht", false],
])("compares whole employer words in %s and %s", (a, b, expected) => {
  expect(sameEmployer(a, b)).toBe(expected);
  expect(sameEmployer(b, a)).toBe(expected);
});

test("compares optional fields on both sides and treats missing amounts as zero", () => {
  const own = { kv_basis_cent: 100, pv_cent: 0, wahl_cent: 10, erstattet_cent: 0 };
  const reported = { kv_basis_cent: 100, pv_cent: 0, zuschuss_cent: 20 };
  expect(differingKeys(own, reported).toSorted()).toEqual(["zuschuss_cent"]);
});

describe("Lohnsteuerbescheinigung", () => {
  test("maps every supported line to cents", () => {
    const { titel, entry, nichtUebernommen } = draft(
      lstb(
        "<BruttoArbLohn>54321.09</BruttoArbLohn><LSteuer>8765.43</LSteuer><Soli>12.34</Soli><ArbnKiSteuer>788.88</ArbnKiSteuer>" +
          "<ArbgAnteilRenVers>5051.86</ArbgAnteilRenVers><ArbnAnteilRenVers>5051.87</ArbnAnteilRenVers>" +
          "<StFreiGeKrankVers>1.01</StFreiGeKrankVers><StFreiPrKrankVers>2.02</StFreiPrKrankVers><StFreiGePflegVers>3.03</StFreiGePflegVers>" +
          "<ArbnAnteilKrankVers>4400.01</ArbnAnteilKrankVers><ArbnAnteilPflegVers>1303.70</ArbnAnteilPflegVers>" +
          "<ArbnAnteilArblVers>706.17</ArbnAnteilArblVers><StFreiArbgLeistg>240.00</StFreiArbgLeistg><PauschArbgLeistg>99.90</PauschArbgLeistg>",
      ),
    );
    expect(titel).toBe("Lohnsteuerbescheinigung");
    expect(entry).toEqual({
      kind: "lstb",
      payload: {
        arbeitgeber_label: "Müller & Söhne GmbH",
        steuerklasse: 1,
        brutto_cent: 5_432_109,
        lohnsteuer_cent: 876_543,
        soli_cent: 1_234,
        kist_cent: 78_888,
        rv_ag_cent: 505_186,
        rv_an_cent: 505_187,
        kv_an_cent: 440_001,
        pv_an_cent: 130_370,
        av_an_cent: 70_617,
        kv_zuschuss_24a_cent: 101,
        kv_zuschuss_24b_cent: 202,
        kv_zuschuss_24c_cent: 303,
        ag_fahrt_stfrei_cent: 24_000,
        ag_fahrt_pausch_cent: 9_990,
      },
    });
    expect(nichtUebernommen).toEqual([]);
  });

  test("treats missing mandatory amounts as zero and omits missing optional ones", () => {
    const { payload } = draft(lstb("<BruttoArbLohn>100.00</BruttoArbLohn>")).entry;
    expect(payload).toMatchObject({ brutto_cent: 10_000, soli_cent: 0, av_an_cent: 0 });
    expect(payload).toMatchObject({ ag_fahrt_stfrei_cent: undefined, kv_zuschuss_24a_cent: undefined });
  });

  test("names every non-zero value the app cannot hold, known or not", () => {
    const { nichtUebernommen } = draft(
      lstb(
        "<Grossbuchstaben>S</Grossbuchstaben><BruttoArbLohn>100.00</BruttoArbLohn><EhegKiSteuer>0.00</EhegKiSteuer>" +
          "<LeistungenProgVorbeh>-812.50</LeistungenProgVorbeh><VBez><Wert>300.00</Wert><Jahr>2020</Jahr></VBez><NeuesFeld>7.00</NeuesFeld>",
      ),
    );
    expect(nichtUebernommen).toEqual([
      { label: "Großbuchstaben", text: "S" },
      { label: "Leistungen mit Progressionsvorbehalt", cent: -81_250 },
      { label: "Versorgungsbezüge", cent: 30_000 },
      { label: "NeuesFeld", cent: 700 },
    ]);
  });

  test("uses the first tax class like the official rules and names the others", () => {
    const { entry, nichtUebernommen } = draft(lstb("<BruttoArbLohn>100.00</BruttoArbLohn>", ["1", "1", "4", "0"]));
    expect(entry.payload).toMatchObject({ steuerklasse: 1 });
    expect(nichtUebernommen).toEqual([{ label: "Weitere Steuerklasse", text: "4" }]);
  });

  test("names a certified allowance once even if it spans several periods", () => {
    const xml = lstb("<BruttoArbLohn>100.00</BruttoArbLohn>", ["1", "1"]).replaceAll(
      "<ELStAM>",
      "<ELStAM><Steuerfreibetrag>1200</Steuerfreibetrag>",
    );
    expect(draft(xml).nichtUebernommen).toEqual([
      { label: "Eingetragener Steuerfreibetrag, siehe Jahresangaben", cent: 120_000 },
    ]);
  });

  test("offers no entry when the app could only store it wrongly", () => {
    expect(grund(lstb("<BruttoArbLohn>-5.00</BruttoArbLohn>"))).toContain("negative");
    expect(grund(lstb("<BruttoArbLohn>5.00</BruttoArbLohn>", ["0"]))).toContain("Steuerklasse");
    expect(grund(lstb("<BruttoArbLohn>5.00</BruttoArbLohn>", []))).toContain("Steuerklasse");
    expect(grund(lstb("<BruttoArbLohn>5.00</BruttoArbLohn>", ["1"], "12345678901"))).toContain("Person");
  });
});

const beitrag = (art: string, betrag: string, { merkmal = "1", traegt = "3", waehrung = "EUR" } = {}) =>
  `<Beitragsdaten><BetragArt>${art}</BetragArt><MerkmalBeitragArt>${merkmal}</MerkmalBeitragArt>` +
  `<MerkmalBeiTrag>${traegt}</MerkmalBeiTrag><Waehrung>${waehrung}</Waehrung><Betrag>${betrag}</Betrag></Beitragsdaten>`;

describe("Kranken- und Pflegeversicherung", () => {
  const nehmer = `<WeiterePerson><NatPerson><IdNr>${idnr}</IdNr></NatPerson></WeiterePerson>`;
  const firma = "<WeiterePerson><NNPers><Firmenname>Jobcenter</Firmenname></NNPers></WeiterePerson>";
  const krv = (beitraege: string, weitere = nehmer, versichert = idnr) =>
    `<VaSt_KRV xmlns="http://finkonsens.de/elster/elstervast/vastkrv/v202501" version="202501"><BetroffenerFall><Meldejahr>2025</Meldejahr>` +
    `<BetroffenePerson><NatPerson><IdNr>${versichert}</IdNr></NatPerson>${weitere}</BetroffenePerson></BetroffenerFall>` +
    `<Vertragsdaten>${beitraege}</Vertragsdaten></VaSt_KRV>`;

  test("sums statutory contributions, refunds and subsidies by type", () => {
    const { entry, nichtUebernommen } = draft(
      krv(
        beitrag("01", "100.00") +
          beitrag("02", "2000.10") +
          beitrag("02", "0.90") +
          beitrag("05", "300.00") +
          beitrag("06", "10.00") +
          beitrag("07", "20.00") +
          beitrag("10", "5.00") +
          beitrag("15", "50.00") +
          beitrag("16", "9.00") +
          beitrag("17", "8.00") +
          beitrag("18", "1.00"),
      ),
    );
    expect(entry).toEqual({
      kind: "vor.kv_meldung",
      payload: {
        kv_basis_cent: 210_100,
        ohne_krankengeld_cent: 10_000,
        pv_cent: 30_000,
        erstattet_cent: 3_500,
        erstattet_mit_krankengeld_cent: 2_000,
        zuschuss_cent: 5_000,
      },
    });
    expect(nichtUebernommen).toEqual([]);
  });

  test("keeps a pure refund", () => {
    expect(draft(krv(beitrag("07", "150.00"))).entry.payload).toEqual({
      kv_basis_cent: 0,
      pv_cent: 0,
      erstattet_cent: 15_000,
      erstattet_mit_krankengeld_cent: 15_000,
    });
  });

  test("excludes contributions paid by third parties unless a company holds the policy", () => {
    const beitraege = beitrag("02", "10.00") + beitrag("02", "90.00", { traegt: "1" });
    const own = draft(krv(beitraege));
    expect(own.entry.payload).toMatchObject({ kv_basis_cent: 1_000 });
    expect(own.nichtUebernommen).toEqual([{ label: "Von Dritten getragener Beitrag", cent: 9_000 }]);
    expect(draft(krv(beitraege, firma)).entry.payload).toMatchObject({ kv_basis_cent: 10_000 });
  });

  test("names totals and private contributions instead of adding them", () => {
    const { entry, nichtUebernommen } = draft(
      krv(
        beitrag("02", "10.00") +
          beitrag("11", "12.00") +
          beitrag("01", "70.00", { merkmal: "2" }) +
          beitrag("99", "3.00"),
      ),
    );
    expect(entry.payload).toMatchObject({ kv_basis_cent: 1_000 });
    expect(nichtUebernommen).toEqual([
      { label: "Gesamtbeitrag Krankenversicherung inklusive Wahlleistungen", cent: 1_200 },
      { label: "Beitrag zur privaten Kranken- oder Pflegeversicherung", cent: 7_000 },
      { label: "Beitragsart 99", cent: 300 },
    ]);
  });

  test("offers no entry for other people, private insurance, foreign currency or negative subsidies", () => {
    expect(grund(krv(beitrag("02", "10.00"), nehmer, "12345678901"))).toContain("Person");
    expect(grund(krv(beitrag("02", "10.00"), nehmer.replace(idnr, "12345678901")))).toContain("Person");
    expect(grund(krv(beitrag("02", "10.00"), ""))).toContain("Person");
    expect(grund(krv(beitrag("01", "10.00", { merkmal: "2" })))).toContain("gesetzlich");
    expect(grund(krv(beitrag("02", "10.00", { waehrung: "CHF" })))).toContain("Währung");
    expect(grund(krv(beitrag("02", "10.00") + beitrag("17", "8.00")))).toContain("negative");
  });

  test("does not take the policy holder for a missing insured person", () => {
    const xml = krv(beitrag("02", "10.00")).replace(`<NatPerson><IdNr>${idnr}</IdNr></NatPerson><W`, "<W");
    expect(grund(xml)).toContain("Person");
  });
});

const lersl = (betraege: string[]) =>
  `<VaSt_LErsL version="202501"><Zuflussjahr>2025</Zuflussjahr><LeistungsEmpfaenger><IdNr>${idnr}</IdNr></LeistungsEmpfaenger>` +
  betraege.map((betrag) => `<Leistung><Betrag>${betrag}</Betrag><Art>Krankengeld</Art></Leistung>`).join("") +
  "</VaSt_LErsL>";

describe("Lohnersatzleistungen", () => {
  test("nets repayments and keeps the health-related type out of the entry", () => {
    const beleg = draft(lersl(["1500.00", "-200.50"]));
    expect(beleg).toEqual({
      titel: "Lohnersatzleistung",
      entry: { kind: "est1a.lohnersatz", payload: { betrag_cent: 129_950, ausland: false } },
      nichtUebernommen: [],
    });
  });

  test("offers no entry for a net repayment or an empty receipt", () => {
    expect(grund(lersl(["-10.00"]))).toContain("negative");
    expect(grund(lersl([]))).toContain("keinen Betrag");
  });
});

test("names receipts without a counterpart in the app", () => {
  const ohneEntry = { entry: null, nichtUebernommen: [] };
  expect(mapBeleg("<VaSt_RBM version='202501'/>", idnr)).toEqual({
    ...ohneEntry,
    titel: "Rentenbezugsmitteilung",
    grund: null,
  });
  expect(mapBeleg("<VaSt_Pers2 version='1'/>", idnr)).toEqual({
    ...ohneEntry,
    titel: "Stammdaten",
    grund: null,
  });
  expect(mapBeleg("<VaSt_Neu/>", idnr).titel).toBe("Bescheinigung VaSt_Neu");
  expect(mapBeleg(lersl(["1.00"]), "12345678901")).toMatchObject({ titel: "Lohnersatzleistung", entry: null });
});

test("names a receipt by its type when ELSTER did not deliver the content", () => {
  expect(belegTitel("VaSt_LStB")).toBe("Lohnsteuerbescheinigung");
});
