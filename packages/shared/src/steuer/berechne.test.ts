import { expect, test } from "bun:test";
import type { Profile } from "../contracts/profile";
import { answerPatch, defaultAngaben, mergeYearAnswers, yearFields } from "../contracts/tax-year";
import { berechne, eingabenSha256, type TaxEntry } from "./berechne";
import type { SupportedTaxYear } from "./jahreswerte";
import type { KalenderSumme } from "./kalender";

const angaben = { ...defaultAngaben, beruf: "IT" };
const profile: Profile = {
  person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
  adressen: [{ id: "home", strasse: "Hauptstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
  bufa: "5101",
  bank: { keine: true },
  religion: [{ ab: "2022-01-01", code: "11" }],
  staetten: [
    { id: "office", label: "Büro", strasse: "Beispielweg", plz: "46535", ort: "Dinslaken", von: "2020-01-01" },
  ],
};
const meta = { titel: "Test", herkunft: "nutzer", via: "test" } as const;
const device: TaxEntry<"n.arbeitsmittel"> = {
  ...meta,
  id: "device",
  kind: "n.arbeitsmittel",
  datum: "2022-10-01",
  payload: { betrag_cent: 360_001, ust_pct: 19, beruflicher_anteil_pct: 100, nutzungsdauer_jahre: 3 },
};
const route: TaxEntry<"n.wege"> = {
  ...meta,
  id: "route",
  kind: "n.wege",
  payload: {
    staette_id: "office",
    wohnort_id: "home",
    km: 150,
    km_pkw: 100,
    km_sammel: 30,
    km_oepnv: 20,
  },
};
const home: TaxEntry<"n.homeoffice"> = {
  ...meta,
  id: "home",
  kind: "n.homeoffice",
  payload: {},
};
const keinKalender: KalenderSumme = { fahrten: {}, strecken: [], homeofficeTage: 0 };
const kalender = (jahr: number, tage: number, homeofficeTage = 0): KalenderSumme => ({
  strecken: [{ staette_id: "office", wohnort_id: "home", von: `${jahr}-01-01`, bis: `${jahr}-12-31`, tage }],
  fahrten: { office: { von: `${jahr}-01-01`, bis: `${jahr}-12-31`, tage } },
  homeofficeTage,
});
const fahrtKalender = kalender(2025, 200, 121);

function calculate(
  jahr: SupportedTaxYear,
  entries: TaxEntry[],
  equipment: TaxEntry<"n.arbeitsmittel">[] = [],
  summe = keinKalender,
) {
  return berechne(jahr, profile, { angaben }, entries, equipment, summe);
}

test("deducts gross GWG and computers once, and assigns linear AfA by month down to the last cent", () => {
  const gwg: TaxEntry<"n.arbeitsmittel"> = {
    ...device,
    id: "gwg",
    payload: { ...device.payload, betrag_cent: 95_200 },
  };
  const computer: TaxEntry<"n.arbeitsmittel"> = {
    ...device,
    id: "computer",
    payload: { ...device.payload, ist_computer: true },
  };
  const rows = [gwg, device, computer];
  const allocations = ([2022, 2023, 2024, 2025] as const).map((jahr) =>
    calculate(jahr, [], rows).eingaben.arbeitsmittel.map(({ id, cent }) => [id, cent]),
  );
  expect(allocations).toEqual([
    [
      ["computer", 360_001],
      ["device", 30_000],
      ["gwg", 95_200],
    ],
    [["device", 120_000]],
    [["device", 120_001]],
    [["device", 90_000]],
  ]);
  const nextCent = { ...gwg, payload: { ...gwg.payload, betrag_cent: 95_201, nutzungsdauer_jahre: 3 } };
  expect(calculate(2022, [], [nextCent]).vorschau.werbungskosten.arbeitsmittelCent).toBe(7933);
  const missingDuration: TaxEntry<"n.arbeitsmittel"> = {
    ...meta,
    id: "desk",
    kind: "n.arbeitsmittel",
    datum: "2022-01-10",
    payload: { betrag_cent: 130_000, ust_pct: 19, beruflicher_anteil_pct: 100 },
  };
  const missingResult = calculate(2022, [], [missingDuration]);
  expect(missingResult.vorschau.werbungskosten.arbeitsmittelCent).toBe(0);
  expect(missingResult.fehler.map(({ code }) => code)).toEqual(["arbeitsmittel-nutzungsdauer"]);
});

test("checks GWG at full net price and rounds the work share before allocating monthly AfA", () => {
  const payload = { ...device.payload, beruflicher_anteil_pct: 50, betrag_cent: 95_201 };
  const desk = { ...device, payload };
  const gwg = { ...device, payload: { ...payload, betrag_cent: 95_200 } };
  const computer = { ...device, payload: { ...payload, ist_computer: true, beruflicher_anteil_pct: 1 } };
  expect(calculate(2022, [], [gwg]).vorschau.werbungskosten.arbeitsmittelCent).toBe(47_600);
  expect(calculate(2022, [], [computer]).vorschau.werbungskosten.arbeitsmittelCent).toBe(952);
  const amounts = ([2022, 2023, 2024, 2025] as const).map(
    (jahr) => calculate(jahr, [], [desk]).vorschau.werbungskosten.arbeitsmittelCent,
  );
  expect(amounts).toEqual([3967, 15_867, 15_867, 11_900]);
});

test("excludes Sammelbeförderung, caps non-car km and compares transit costs against total annual allowance", () => {
  const mixed: TaxEntry<"n.wege"> = {
    ...route,
    payload: {
      staette_id: "office",
      wohnort_id: "home",
      km: 30,
      km_pkw: 10,
      km_sammel: 0,
      km_oepnv: 20,
      oepnv_kosten_cent: 80_000,
    },
  };
  const hundredDays = kalender(2025, 100);
  expect(calculate(2025, [mixed], [], hundredDays).vorschau.werbungskosten.wegeCent).toBe(98_000);
  expect(
    calculate(2025, [{ ...mixed, payload: { ...mixed.payload, oepnv_kosten_cent: 120_000 } }], [], hundredDays).vorschau
      .werbungskosten.wegeCent,
  ).toBe(120_000);

  const sharedOnly: TaxEntry<"n.wege"> = {
    ...route,
    payload: {
      staette_id: "office",
      wohnort_id: "home",
      km: 30,
      km_pkw: 0,
      km_sammel: 30,
      km_oepnv: 0,
    },
  };
  expect(calculate(2025, [sharedOnly], [], hundredDays).vorschau.werbungskosten.wegeCent).toBe(0);
  expect(calculate(2025, [sharedOnly], [], hundredDays).vorschau.mobilitaetspraemie).toEqual({
    antrag: false,
    maximalCent: 0,
  });

  const byCarAndOther = calculate(2025, [route], [], fahrtKalender).vorschau;
  // WHY: only the 100 km by car and 20 km by public transport count towards the allowance.
  expect(byCarAndOther.werbungskosten.wegeCent).toBe(880_000);
  const twoRoutes = calculate(
    2025,
    [{ ...route, payload: { ...route.payload, km_pkw: 0, km_sammel: 0, km_oepnv: 150 } }],
    [],
    fahrtKalender,
  ).vorschau;
  expect(twoRoutes.werbungskosten.wegeCent).toBe(450_000);
  expect(byCarAndOther.mobilitaetspraemie).toEqual({ antrag: true, maximalCent: 105_980 });
  expect(
    calculate(
      2022,
      [{ ...route, payload: { ...route.payload, km: 20, km_pkw: 20, km_oepnv: 0, km_sammel: 0 } }],
      [],
      kalender(2022, 200),
    ).vorschau.mobilitaetspraemie,
  ).toEqual({ antrag: false, maximalCent: 0 });
});

// UPSTREAM: BMF Entfernungspauschalen Rz. 22, examples 6 and 7 with the 2022 rate.
test.each([
  [30, 70, 216_000, 700_800, 80_892],
  [3, 22, 0, 173_800, 5_852],
  [3, 22, 174_600, 174_600, 5_852],
])("gives the car the higher rate first: %i km car, %i km train", (km_pkw, km_oepnv, ticket, wegeCent, praemieCent) => {
  const payload = {
    ...route.payload,
    km: km_pkw + km_oepnv,
    km_pkw,
    km_sammel: 0,
    km_oepnv,
    oepnv_kosten_cent: ticket,
  };
  const { vorschau } = calculate(2025, [{ ...route, payload }], [], kalender(2025, 220));
  expect(vorschau.werbungskosten.wegeCent).toBe(wegeCent);
  expect(vorschau.mobilitaetspraemie).toEqual({ antrag: true, maximalCent: praemieCent });
});

test("derives 2022 and 2023+ homeoffice, travel and meal rates", () => {
  const entries = [
    { ...home, payload: { kein_anderer_arbeitsplatz: true } },
    {
      ...meta,
      id: "car",
      kind: "n.reise",
      payload: {
        tage: 1,
        fahrzeug: "pkw",
        km_gefahren: 100,
        uebernachtung_cent: 1500,
        reisenebenkosten_cent: 200,
        erstattung_cent: 500,
      },
    },
    { ...meta, id: "motor", kind: "n.reise", payload: { tage: 1, fahrzeug: "sonst_motor", km_gefahren: 10 } },
    { ...meta, id: "direct", kind: "n.reise", payload: { tage: 1, fahrtkosten_cent: 800 } },
    { ...meta, id: "company-car", kind: "n.reise", payload: { tage: 2, firmenwagen: true, uebernachtung_cent: 500 } },
    {
      ...meta,
      id: "meals",
      kind: "n.verpflegung",
      payload: { tage_8h: 1, tage_anab: 2, tage_24h: 1, kuerzung_cent: 500, erstattung_cent: 300 },
    },
  ] satisfies TaxEntry[];
  expect(calculate(2022, entries, [], kalender(2022, 0, 211)).vorschau.werbungskosten).toMatchObject({
    homeofficeCent: 60_000,
    reisenCent: 5700,
    verpflegungCent: 6200,
  });
  const legacyTrip = { tage: 1, firmenwagen: true, fahrtkosten_cent: 10_000 } as const;
  expect(
    calculate(2025, [{ ...meta, id: "legacy-company-car", kind: "n.reise", payload: legacyTrip }]).vorschau
      .werbungskosten.reisenCent,
  ).toBe(0);
  const future = calculate(2023, entries, [], kalender(2023, 0, 211));
  expect(future.vorschau.werbungskosten.homeofficeCent).toBe(126_000);
  expect(future.eingaben.hoOhne.map(({ id }) => id)).toEqual(["home"]);
  expect(future.eingaben.hoOhne.map(({ payload }) => payload.tage)).toEqual([210]);
});

test("returns server plausibilities, the capped homeoffice days and calendar consistency", () => {
  const work = { ...route, payload: { ...route.payload, km: 151 } };
  const baseEntries: TaxEntry[] = [
    work,
    home,
    { ...meta, id: "unassigned", kind: "offen", payload: {} },
    {
      ...meta,
      id: "lstb",
      kind: "lstb",
      payload: {
        arbeitgeber_label: "AG",
        steuerklasse: 4,
        brutto_cent: 3_000_000,
        lohnsteuer_cent: 300_000,
        kist_cent: 100,
        soli_cent: 0,
        rv_an_cent: 0,
        rv_ag_cent: 0,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    },
  ];
  const result = calculate(2022, baseEntries, [], kalender(2022, 244, 122));
  expect(result.fehler.map(({ code }) => code)).toEqual(["wege-km"]);
  expect(result.eingaben.hoRegulaer.map(({ payload }) => payload.tage)).toEqual([120]);
  expect(result.hinweise.map(({ code }) => code)).toEqual([
    "sa-kirchensteuer-erstattung",
    "steuerklasse",
    "religion-kist",
    "offen",
  ]);
  expect(calculate(2024, baseEntries, [], kalender(2024, 244, 122)).fehler.map(({ code }) => code)).toEqual([
    "wege-km",
  ]);

  const second = { ...route, id: "route-2" };
  const secondHome = { ...home, id: "home-2" };
  expect(
    calculate(2025, [route, second, home, secondHome], [], fahrtKalender).fehler.map(({ code, ref }) => [code, ref]),
  ).toEqual([
    ["wege-doppelt", { entryIds: ["route", "route-2"] }],
    ["homeoffice-doppelt", { entryIds: ["home", "home-2"] }],
  ]);
  expect(calculate(2025, [route], [], keinKalender).fehler.map(({ code, ref }) => [code, ref])).toEqual([
    ["wege-ohne-fahrtage", { entryIds: ["route"] }],
  ]);
  expect(calculate(2025, [home], [], keinKalender).fehler.map(({ code, ref }) => [code, ref])).toEqual([
    ["homeoffice-ohne-tage", { entryIds: ["home"] }],
  ]);
  const unused = calculate(2025, [], [], fahrtKalender).hinweise;
  expect(unused.map(({ code, text }) => [code, text])).toEqual([
    [
      "kalender-fahrten",
      "Laut Kalender fährst du an 200 Tagen zu „Stätte 1“ zur Arbeit. Leg dafür einen Arbeitsweg an, damit sie zählen.",
    ],
    [
      "kalender-homeoffice",
      "Laut Kalender arbeitest du an 121 Tagen im Homeoffice. Leg einen Homeoffice-Eintrag an, damit sie zählen.",
    ],
  ]);
});

test("takes the commute period and days of a Stätte from the calendar", () => {
  const { eingaben, vorschau } = calculate(2025, [route, home], [], {
    strecken: [{ staette_id: "office", wohnort_id: "home", von: "2025-03-03", bis: "2025-10-31", tage: 150 }],
    fahrten: { office: { von: "2025-03-03", bis: "2025-10-31", tage: 150 } },
    homeofficeTage: 40,
  });
  expect(eingaben.wege[0]?.payload).toMatchObject({ von: "2025-03-03", bis: "2025-10-31", tage: 150 });
  expect(vorschau.werbungskosten.homeofficeCent).toBe(40 * 600);
});

test("hashes canonical tax input and invalidates after an ELSTER-relevant profile, year or cross-year equipment change", () => {
  const hash = eingabenSha256(2025, profile, angaben, [route, home], [device], fahrtKalender);
  expect(
    eingabenSha256(
      2025,
      profile,
      { ...angaben, confirmedNo: ["elstam_freibetrag"] },
      [route, home],
      [device],
      fahrtKalender,
    ),
  ).toBe(hash);
  const open = mergeYearAnswers(angaben, { zuruecknehmen: [...yearFields] });
  const declined = mergeYearAnswers(open, answerPatch(yearFields.map((field) => [field, false])));
  expect(eingabenSha256(2025, profile, declined, [route, home], [device], fahrtKalender)).toBe(
    eingabenSha256(2025, profile, open, [route, home], [device], fahrtKalender),
  );
  const { bufa, ...rest } = profile;
  expect(eingabenSha256(2025, { ...rest, bufa }, angaben, [home, route], [device], fahrtKalender)).toBe(hash);
  expect(
    eingabenSha256(2025, { ...profile, telefon: "012345" }, angaben, [route, home], [device], fahrtKalender),
  ).not.toBe(hash);
  const relabeled = profile.staetten.map((staette) => ({ ...staette, ki_name: "Hauptjob", bis: "2025-12-31" }));
  expect(
    eingabenSha256(2025, { ...profile, staetten: relabeled }, angaben, [route, home], [device], fahrtKalender),
  ).toBe(hash);
  expect(
    eingabenSha256(2025, profile, { ...angaben, beruf: "Entwicklung" }, [route, home], [device], fahrtKalender),
  ).not.toBe(hash);
  expect(
    eingabenSha256(2025, profile, angaben, [route, home], [{ ...device, datum: "2022-11-01" }], fahrtKalender),
  ).not.toBe(hash);
});

test("hashes only equipment relevant to the selected year", () => {
  const purchase = { ...device, datum: "2023-02-01" };
  const future = { ...device, id: "future", datum: "2025-01-01" };
  const exhausted = {
    ...device,
    id: "exhausted",
    datum: "2022-01-01",
    payload: { ...device.payload, nutzungsdauer_jahre: 2 },
  };
  const gwg = { ...device, id: "gwg", payload: { ...device.payload, betrag_cent: 5000 } };
  const incomplete = { ...device, id: "incomplete", payload: { ...device.payload, nutzungsdauer_jahre: undefined } };
  const currentHash = eingabenSha256(2024, profile, angaben, [], [purchase], keinKalender);
  expect(eingabenSha256(2024, profile, angaben, [], [purchase, future, exhausted, gwg], keinKalender)).toBe(
    currentHash,
  );
  expect(eingabenSha256(2024, profile, angaben, [], [purchase, incomplete], keinKalender)).not.toBe(currentHash);
});

const sale = (
  id: string,
  jahr: SupportedTaxYear,
  erloes_cent: number,
  payload: Partial<TaxEntry<"so.veraeusserung">["payload"]> = {},
): TaxEntry<"so.veraeusserung"> => ({
  ...meta,
  id,
  kind: "so.veraeusserung",
  payload: {
    asset: "BTC",
    plattform: "Binance",
    angeschafft_am: `${jahr}-01-02`,
    veraeussert_am: `${jahr}-06-30`,
    erloes_cent,
    anschaffung_cent: 0,
    wk_cent: 0,
    ...payload,
  },
});
const reward = (
  id: string,
  betrag_cent: number,
  art: TaxEntry<"so.leistung">["payload"]["art"] = "staking",
  wk_cent?: number,
): TaxEntry<"so.leistung"> => ({ ...meta, id, kind: "so.leistung", payload: { betrag_cent, art, wk_cent } });

test.each([
  [2023, 59_999, 59_999, 0],
  [2023, 59_900, 59_900, 0],
  [2023, 60_000, 60_000, 60_000],
  [2023, 60_100, 60_100, 60_100],
  [2024, 99_999, 99_999, 0],
  [2024, 99_900, 99_900, 0],
  [2024, 100_000, 100_000, 100_000],
  [2024, 100_100, 100_100, 100_100],
] as const)(
  "§ 23 Freigrenze %i: %i Cent Erlös ergibt %i Gewinn, davon %i steuerpflichtig",
  (jahr, erloes, gewinn, steuerpflichtig) => {
    expect(calculate(jahr, [sale("sale", jahr, erloes)]).vorschau.so.veraeusserungen).toEqual({
      gewinnCent: gewinn,
      freigrenzeCent: jahr === 2023 ? 60_000 : 100_000,
      steuerpflichtigCent: steuerpflichtig,
    });
  },
);

test("checks SO Freigrenzen in exact cents before rounding XML euros", () => {
  const exactSale = calculate(2025, [sale("s", 2025, 100_050, { anschaffung_cent: 50 })]);
  expect(exactSale.vorschau.so.veraeusserungen).toEqual({
    gewinnCent: 100_000,
    freigrenzeCent: 100_000,
    steuerpflichtigCent: 100_000,
  });
  expect(exactSale.eingaben.soVeraeusserungen[0]).toMatchObject({ erloes: 1_000, kosten: 0, wk: 0, gewinn: 1_000 });

  const zeroGain = calculate(2025, [sale("z", 2025, 50, { anschaffung_cent: 50 })]);
  expect(zeroGain.vorschau.so.veraeusserungen.gewinnCent).toBe(0);
  expect(zeroGain.eingaben.soVeraeusserungen[0]).toMatchObject({ erloes: 0, kosten: 0, wk: 0, gewinn: 0 });

  const splitRewards = calculate(2025, [reward("r1", 25_550), reward("r2", 50)]);
  expect(splitRewards.vorschau.so.leistungen).toEqual({
    einkuenfteCent: 25_600,
    freigrenzeCent: 25_600,
    steuerpflichtigCent: 25_600,
  });
  expect(splitRewards.eingaben.soLeistungen.reduce((sum, row) => sum + row.euro, 0)).toBe(256);

  const zeroIncomeLoss = calculate(2025, [reward("loss", 0, "staking", 500)]);
  expect(zeroIncomeLoss.vorschau.so.leistungen.einkuenfteCent).toBe(-500);
  expect(zeroIncomeLoss.eingaben.soLeistungen).toMatchObject([{ euro: 0 }]);
  expect(zeroIncomeLoss.eingaben.soLeistungWk).toBe(5);

  const wrongYearReward = calculate(2025, [{ ...reward("old", 1_000), datum: "2024-12-31" }]);
  expect(wrongYearReward.fehler).toEqual([
    { code: "so-leistung-jahr", text: expect.any(String), ref: { entryIds: ["old"] } },
  ]);
});

test.each([
  [25_599, undefined, 25_599, 0],
  [25_500, undefined, 25_500, 0],
  [25_600, undefined, 25_600, 25_600],
  [25_700, undefined, 25_700, 25_700],
  [30_000, 4_400, 25_600, 25_600],
  [30_000, 4_401, 25_599, 0],
] as const)(
  "§ 22 Nr. 3 Freigrenze: %i Cent Zufluss mit %p Cent WK ergibt %i, davon %i steuerpflichtig",
  (betrag, wk, einkuenfte, steuerpflichtig) => {
    expect(calculate(2025, [reward("reward", betrag, "lending", wk)]).vorschau.so.leistungen).toEqual({
      einkuenfteCent: einkuenfte,
      freigrenzeCent: 25_600,
      steuerpflichtigCent: steuerpflichtig,
    });
  },
);

test("keeps § 23 and § 22 Nr. 3 apart, reports losses and rejects sales outside the year", () => {
  const result = calculate(2023, [
    sale("gain", 2023, 50_000),
    sale("loss", 2023, 10_000, { anschaffung_cent: 70_000, wk_cent: 1 }),
    reward("staking", 30_000),
  ]);
  expect(result.vorschau.so).toEqual({
    eintraege: 3,
    veraeusserungen: { gewinnCent: -10_001, freigrenzeCent: 60_000, steuerpflichtigCent: 0 },
    leistungen: { einkuenfteCent: 30_000, freigrenzeCent: 25_600, steuerpflichtigCent: 30_000 },
  });
  expect(result.eingaben.soVeraeusserungen.map(({ gewinn }) => gewinn)).toEqual([500, -601]);
  expect(result.fehler).toEqual([]);
  expect(calculate(2024, [sale("old", 2023, 1_000)]).fehler).toEqual([
    { code: "so-jahr", text: expect.any(String), ref: { entryIds: ["old"] } },
  ]);
});

test("merges more than 99 sales by platform and asset, then by platform, and more than 15 rewards in 2022", () => {
  const coins = ["BTC", "ETH", "SOL"];
  const sales = Array.from({ length: 130 }, (_, index) =>
    sale(`s${String(index).padStart(3, "0")}`, 2024, 10_000 + index, {
      asset: coins[index % 3],
      plattform: index % 2 ? "Kraken" : "Binance",
      anschaffung_cent: 5_000,
      wk_cent: 25,
    }),
  );
  const merged = calculate(2024, sales).eingaben.soVeraeusserungen;
  expect(merged).toHaveLength(6);
  expect(merged.map(({ rows }) => rows.length)).toEqual([22, 22, 22, 22, 21, 21]);
  expect(merged[0]).toMatchObject({ text: "BTC (Binance), 22 Veräußerungen", kosten: 1_100, wk: 5 });
  expect(calculate(2024, sales.slice(0, 99)).eingaben.soVeraeusserungen).toHaveLength(99);
  const assets = sales.map((row, index) => ({ ...row, payload: { ...row.payload, asset: `COIN${index}` } }));
  expect(calculate(2024, assets).eingaben.soVeraeusserungen.map(({ text }) => text)).toEqual([
    "Kryptowerte (Binance), 65 Veräußerungen",
    "Kryptowerte (Kraken), 65 Veräußerungen",
  ]);
  const wallets = assets.map((row, index) => ({ ...row, payload: { ...row.payload, plattform: `Anbieter ${index}` } }));
  expect(calculate(2024, wallets).eingaben.soVeraeusserungen).toMatchObject([
    { text: "Kryptowerte, 130 Veräußerungen", erloes: 13_083, kosten: 6_500, wk: 32, gewinn: 6_551 },
  ]);

  const rewards = Array.from({ length: 16 }, (_, index) => reward(`r${String(index).padStart(2, "0")}`, 1_050));
  expect(calculate(2022, rewards).eingaben.soLeistungen).toMatchObject([{ text: "Staking, 16 Zuflüsse", euro: 168 }]);
  expect(calculate(2023, rewards).eingaben.soLeistungen).toHaveLength(16);
  const mixed = rewards.map((row, index) => ({
    ...row,
    payload: { ...row.payload, art: (["staking", "lending", "airdrop", "sonstige"] as const)[index % 4]! },
  }));
  expect(calculate(2022, mixed).eingaben.soLeistungen.map(({ text }) => text)).toEqual([
    "Staking, 4 Zuflüsse",
    "Lending, 4 Zuflüsse",
    "Airdrops, 4 Zuflüsse",
    "Sonstige Leistungen, 4 Zuflüsse",
  ]);
});

const certificate = (
  id: string,
  payload: Partial<TaxEntry<"kap.bescheinigung">["payload"]>,
): TaxEntry<"kap.bescheinigung"> => ({
  ...meta,
  id,
  kind: "kap.bescheinigung",
  payload: {
    institut_label: id,
    ertraege_cent: 0,
    aktien_gewinn_cent: 0,
    verlustbescheinigung_aktien_cent: 0,
    verlustbescheinigung_sonst_cent: 0,
    sparer_pb_cent: 0,
    kapest_cent: 0,
    soli_cent: 0,
    kist_cent: 0,
    ...payload,
  },
});
const foreign = (id: string, payload: Partial<TaxEntry<"kap.ohne_abzug">["payload"]>): TaxEntry<"kap.ohne_abzug"> => ({
  ...meta,
  id,
  kind: "kap.ohne_abzug",
  payload: { quelle_label: id, inland: false, ertraege_cent: 0, ...payload },
});

test("warns when the selected rate check would be omitted from the return", () => {
  const year = { angaben: { ...angaben, kap: { guenstiger: true, ueberpruefung: false } } };
  const check = (entries: TaxEntry[]) => berechne(2025, profile, year, entries, [], keinKalender);
  expect(check([]).hinweise).toMatchObject([
    { code: "kap-guenstiger-ohne-eintraege", ref: { angabe: "kap.guenstiger" } },
  ]);
  expect(check([certificate("bank", { ertraege_cent: 0 })]).hinweise).toEqual([]);
  expect(check([foreign("broker", { ertraege_cent: 500 })]).hinweise).toEqual([]);
});

test("sums KAP across banks and flags Sparer-Pauschbetrag, foreign tax share and a missing Antrag", () => {
  const rows = [
    certificate("tr", { ertraege_cent: 60_000, sparer_pb_cent: 45_000, kapest_cent: 3_000, soli_cent: 165 }),
    certificate("bank", { ertraege_cent: 40_000, sparer_pb_cent: 40_000, verlustbescheinigung_aktien_cent: 7_000 }),
    foreign("revolut", { ertraege_cent: 20_000, verlust_sonst_cent: 1_000, ausl_st_offen_cent: 3_000 }),
  ];
  const codes = (result: ReturnType<typeof calculate>) => [
    result.fehler.map(({ code }) => code),
    result.hinweise.map(({ code }) => code),
  ];
  const old = calculate(2022, rows);
  expect(old.vorschau.kap).toEqual({
    eintraege: 3,
    ertraegeCent: 120_000,
    verlusteCent: 8_000,
    sparerPauschbetragCent: 85_000,
    steuerabzugCent: 3_165,
    auslSteuerOffenCent: 3_000,
  });
  expect(codes(old)).toEqual([["kap-antrag"], ["sparer-pauschbetrag"]]);
  expect(old.fehler[0]?.ref).toEqual({ angabe: "kap" });
  const kap = { guenstiger: true, ueberpruefung: false };
  expect(codes(berechne(2023, profile, { angaben: { ...angaben, kap } }, rows, [], keinKalender))).toEqual([[], []]);
  expect(codes(calculate(2023, [certificate("loss", { verlustbescheinigung_sonst_cent: 5_000 })]))).toEqual([[], []]);
  expect(codes(calculate(2024, [certificate("pb", { ertraege_cent: 100, sparer_pb_cent: 101 })]))).toEqual([
    ["kap-antrag"],
    ["sparer-pauschbetrag-ertraege"],
  ]);
  expect(codes(calculate(2025, [foreign("quarter", { ertraege_cent: 10_000, ausl_st_offen_cent: 2_500 })]))).toEqual([
    [],
    [],
  ]);
  const share = calculate(2025, [
    certificate("domestic", { ertraege_cent: 100_000, sparer_pb_cent: 50_000 }),
    foreign("share", { ertraege_cent: 10_000, ausl_st_offen_cent: 3_000 }),
  ]);
  expect(share.hinweise).toEqual([
    { code: "kap-auslaendische-steuer", text: expect.any(String), ref: { entryIds: ["share"] } },
  ]);

  expect(
    codes(
      berechne(
        2025,
        profile,
        { angaben: { ...angaben, kap: { guenstiger: false, ueberpruefung: true } } },
        [],
        [],
        keinKalender,
      ),
    ),
  ).toEqual([["kap-ueberpruefung-ohne-bescheinigung"], []]);

  const undeclared = berechne(
    2025,
    profile,
    {
      angaben: { ...angaben, kap: { guenstiger: false, ueberpruefung: false, sparer_pb_nicht_erklaert_cent: 50_000 } },
    },
    [foreign("revolut", { ertraege_cent: 20_000 })],
    [],
    keinKalender,
  );
  expect(codes(undeclared)).toEqual([[], []]);
  expect(undeclared.vorschau.kap.sparerPauschbetragCent).toBe(50_000);

  const conflictGuenstiger = berechne(
    2025,
    profile,
    { angaben: { ...angaben, kap: { guenstiger: true, ueberpruefung: false, sparer_pb_nicht_erklaert_cent: 10_000 } } },
    [foreign("revolut", { ertraege_cent: 20_000 })],
    [],
    keinKalender,
  );
  expect(codes(conflictGuenstiger)).toEqual([["kap-guenstiger-sppb-nicht-erklaert"], []]);

  const exceededWithUndeclared = berechne(
    2025,
    profile,
    { angaben: { ...angaben, kap: { guenstiger: false, ueberpruefung: true, sparer_pb_nicht_erklaert_cent: 60_000 } } },
    [certificate("tr", { ertraege_cent: 50_000, sparer_pb_cent: 50_000 })],
    [],
    keinKalender,
  );
  expect(codes(exceededWithUndeclared)).toEqual([[], ["sparer-pauschbetrag"]]);
});

const salary: TaxEntry<"lstb"> = {
  ...meta,
  id: "salary",
  kind: "lstb",
  payload: {
    arbeitgeber_label: "Musterbetrieb",
    steuerklasse: 1,
    brutto_cent: 2_000_000,
    lohnsteuer_cent: 150_000,
    soli_cent: 0,
    kist_cent: 10_000,
    rv_an_cent: 0,
    rv_ag_cent: 0,
    kv_an_cent: 100_000,
    pv_an_cent: 20_000,
    av_an_cent: 10_000,
  },
};
const benefit = (betrag_cent: number, ausland = false): TaxEntry<"est1a.lohnersatz"> => ({
  ...meta,
  id: ausland ? "foreign" : "domestic",
  kind: "est1a.lohnersatz",
  payload: { betrag_cent, ausland },
});
const health: TaxEntry<"vor.kv_meldung"> = {
  ...meta,
  id: "health",
  kind: "vor.kv_meldung",
  payload: {
    kv_basis_cent: 50_000,
    ohne_krankengeld_cent: 40_000,
    pv_cent: 10_000,
    erstattet_cent: 5_000,
    zuschuss_cent: 1_000,
    wahl_cent: 6_000,
  },
};

const forWage = (brutto_cent: number) => ({
  ...salary,
  payload: { ...salary.payload, brutto_cent },
});

test.each([
  [2022, "2026-12-31", "2023-10-02", "2029-12-31", 1_315_000],
  [2023, "2027-12-31", "2024-09-02", "2030-12-31", 1_217_400],
  [2024, "2029-01-02", "2025-07-31", "2031-12-31", 1_305_000],
  [2025, "2029-12-31", "2026-07-31", "2032-12-31", 1_336_200],
  [2026, "2030-12-31", "2027-08-02", "2034-01-02", 1_361_400],
] as const)(
  "filing deadlines, Festsetzungsfrist and wage threshold in %i",
  (jahr, antrag, pflicht, pflichtFestsetzungBis, minWage) => {
    const year = { angaben: { ...angaben, elstam_freibetrag: true } };
    expect(berechne(jahr, null, year, [forWage(minWage)], [], keinKalender).vorschau.veranlagung).toEqual({
      art: "antrag",
      gruende: [],
      frist: antrag,
      festsetzungBis: antrag,
    });
    expect(berechne(jahr, null, year, [forWage(minWage + 1)], [], keinKalender).vorschau.veranlagung).toMatchObject({
      art: "pflicht",
      gruende: [{ code: "elstam-freibetrag", norm: "§ 46 Abs. 2 Nr. 4 EStG" }],
      frist: pflicht,
      festsetzungBis: pflichtFestsetzungBis,
    });
  },
);

test("detects class VI but keeps multiple class I certificates and capital income with withholding voluntary", () => {
  expect(
    calculate(2025, [
      salary,
      { ...salary, id: "second", payload: { ...salary.payload, arbeitgeber_label: "Anderer Betrieb" } },
      {
        ...meta,
        id: "cert",
        kind: "kap.bescheinigung",
        payload: {
          institut_label: "Bank",
          ertraege_cent: 125_000,
          aktien_gewinn_cent: 0,
          verlustbescheinigung_aktien_cent: 0,
          verlustbescheinigung_sonst_cent: 0,
          sparer_pb_cent: 100_000,
          kapest_cent: 6250,
          kist_cent: 0,
          soli_cent: 0,
        },
      },
    ]).vorschau.veranlagung.art,
  ).toBe("antrag");
  expect(
    calculate(2025, [{ ...salary, payload: { ...salary.payload, steuerklasse: 6 } }]).vorschau.veranlagung.gruende,
  ).toMatchObject([{ code: "steuerklasse-6", norm: "§ 46 Abs. 2 Nr. 2 EStG" }]);
});

test("checks independent 410-euro thresholds for progressions and taxable SO income", () => {
  expect(
    calculate(2025, [
      salary,
      benefit(20_000),
      benefit(21_000, true),
      reward("reward", 30_000),
      sale("sale", 2025, 99_999),
    ]).vorschau.veranlagung.art,
  ).toBe("antrag");
  const mandatory = calculate(2025, [
    salary,
    benefit(20_000),
    benefit(21_001, true),
    reward("reward", 41_001),
    sale("sale", 2025, 100_000),
  ]);
  expect(mandatory.vorschau.lohnersatzCent).toBe(41_001);
  expect(mandatory.vorschau.veranlagung.gruende.map(({ code }) => code)).toEqual(["lohnersatz", "nebeneinkuenfte"]);
  expect(calculate(2025, [salary, reward("reward", 41_000)]).vorschau.veranlagung.art).toBe("antrag");
  expect(calculate(2025, [salary, reward("reward", 41_001)]).vorschau.veranlagung.art).toBe("pflicht");
  expect(calculate(2025, [salary, sale("sale", 2025, 100_000)]).vorschau.veranlagung.art).toBe("pflicht");
  expect(calculate(2025, [{ ...benefit(1), datum: "2024-12-31" }]).fehler).toMatchObject([
    { code: "lohnersatz-jahr", ref: { entryIds: ["domestic"] } },
  ]);
});

test("shows the earlier deadline when wages would make filing mandatory", () => {
  expect(calculate(2025, [sale("sale", 2025, 150_000)]).vorschau.veranlagung).toMatchObject({
    art: "antrag",
    frist: "2029-12-31",
    hinweis: "Noch kein Arbeitslohn erfasst. Mit Arbeitslohn wäre die Abgabe Pflicht, Frist 31.07.2026.",
  });
  expect(calculate(2026, [benefit(41_001)]).vorschau.veranlagung).toMatchObject({
    art: "antrag",
    hinweis: "Noch kein Arbeitslohn erfasst. Mit Arbeitslohn wäre die Abgabe Pflicht, Frist 02.08.2027.",
  });
});

test("omits the wage notice below or at each threshold and when filing is already mandatory", () => {
  for (const entries of [
    [],
    [benefit(41_000)],
    [reward("reward", 41_000)],
    [benefit(20_000), reward("reward", 30_000)],
  ]) {
    expect(calculate(2025, entries).vorschau.veranlagung).not.toHaveProperty("hinweis");
  }
  for (const entries of [[salary, benefit(41_001)], [sale("sale", 2025, 1_500_000)]]) {
    const { veranlagung } = calculate(2025, entries).vorschau;
    expect(veranlagung.art).toBe("pflicht");
    expect(veranlagung).not.toHaveProperty("hinweis");
  }
});

test.each([
  [1_178_400, "antrag", "2029-01-02", []],
  [1_178_401, "pflicht", "2025-07-31", ["§ 56 Satz 1 Nr. 2 Buchst. a EStDV"]],
])("uses the Grundfreibetrag instead of the 410-euro thresholds without wages: %i", (cent, art, frist, normen) => {
  const { veranlagung } = calculate(2024, [benefit(1_200_000), sale("sale", 2024, cent)]).vorschau;
  expect(veranlagung).toMatchObject({ art, frist });
  expect(veranlagung.gruende.map(({ norm }) => norm)).toEqual(normen);
});

const refund = (erstattet_cent: number) => ({ ...health, payload: { ...health.payload, erstattet_cent } });
const untaxed = (ertraege_cent: number): TaxEntry<"kap.ohne_abzug"> => ({
  ...meta,
  id: "bank",
  kind: "kap.ohne_abzug",
  payload: { quelle_label: "Bank", inland: false, ertraege_cent },
});

test.each([
  [19, 144_400, false, 0],
  [20, 152_000, false, 0],
  [21, 159_600, true, 1_064],
  [30, 228_000, true, 10_640],
] as const)(
  "uses 38 cents from km one but only grants the premium beyond km 20 (%i km)",
  (km, wegeCent, antrag, maximalCent) => {
    const trip = { ...route, payload: { ...route.payload, km, km_pkw: km, km_sammel: 0, km_oepnv: 0 } };
    const { vorschau } = calculate(2026, [trip], [], kalender(2026, 200));
    expect(vorschau.werbungskosten.wegeCent).toBe(wegeCent);
    expect(vorschau.mobilitaetspraemie).toMatchObject({ antrag, maximalCent });
  },
);

test("counts union dues alongside the employee allowance from 2026 without counting them twice", () => {
  const union: TaxEntry<"n.berufsverband"> = {
    ...meta,
    kind: "n.berufsverband",
    id: "union",
    payload: { gewerkschaft: true, betrag_cent: 12_000 },
  };
  const association = { ...union, id: "association", payload: { gewerkschaft: false, betrag_cent: 10_000 } };
  expect(calculate(2025, [union, association]).vorschau.ueberPauschbetragCent).toBe(0);
  expect(calculate(2026, [union, association]).vorschau.ueberPauschbetragCent).toBe(12_000);
  expect(calculate(2026, [union, association, home], [], kalender(2026, 0, 210)).vorschau.ueberPauschbetragCent).toBe(
    25_000,
  );
});

test("includes excess training reimbursements in 2026 expenses", () => {
  const course: TaxEntry<"n.fortbildung"> = {
    ...meta,
    id: "course",
    kind: "n.fortbildung",
    payload: { betrag_cent: 12_000, zuschuss_cent: 15_000 },
  };
  expect(calculate(2025, [course]).vorschau.werbungskosten.fortbildungCent).toBe(0);
  expect(calculate(2026, [course]).vorschau.werbungskosten.fortbildungCent).toBe(-3_000);
});

test("checks both 2026 thresholds for health insurance refunds instead of missing contributions", () => {
  const threshold = { ...salary, payload: { ...salary.payload, brutto_cent: 1_361_400 } };
  expect(calculate(2026, [threshold, refund(41_001)]).vorschau.veranlagung.art).toBe("antrag");
  expect(calculate(2026, [salary, refund(41_000)]).vorschau.veranlagung.art).toBe("antrag");
  expect(calculate(2026, [{ ...salary, payload: { ...salary.payload, kv_an_cent: 0 } }]).vorschau.veranlagung.art).toBe(
    "antrag",
  );
  expect(calculate(2026, [salary, refund(41_001)]).vorschau.veranlagung).toMatchObject({
    art: "pflicht",
    frist: "2027-08-02",
    festsetzungBis: "2034-01-02",
    gruende: [{ code: "kv-pv-erstattung", norm: "§ 46 Abs. 2 Nr. 3 EStG" }],
  });
});

test("keeps independent filing reasons when church tax assessment is requested", () => {
  const werkstudent = { ...salary, payload: { ...salary.payload, kv_an_cent: 0, pv_an_cent: 0 } };
  expect(calculate(2025, [salary, refund(50_000), untaxed(0)]).vorschau.veranlagung.art).toBe("antrag");
  expect(
    calculate(2025, [{ ...werkstudent, payload: { ...werkstudent.payload, brutto_cent: 1_336_200 } }]).vorschau
      .veranlagung.art,
  ).toBe("antrag");
  expect(calculate(2025, [werkstudent]).vorschau.veranlagung).toMatchObject({
    art: "pflicht",
    frist: "2026-07-31",
    gruende: [{ code: "mindestvorsorgepauschale", norm: "§ 46 Abs. 2 Nr. 3 EStG" }],
  });

  const year = {
    angaben: {
      ...angaben,
      antraege: { ...angaben.antraege, kist_kap: true },
      verlust: { ...angaben.verlust, vortrag_festgestellt: true },
    },
  };
  expect(
    berechne(2025, null, year, [werkstudent, untaxed(1)], [], keinKalender).vorschau.veranlagung.gruende,
  ).toMatchObject([
    { code: "mindestvorsorgepauschale", norm: "§ 46 Abs. 2 Nr. 3 EStG" },
    { code: "kap-ohne-abzug", norm: "§ 32d Abs. 3 Satz 3 EStG" },
    { code: "verlustvortrag", norm: "§ 56 Satz 2 EStDV" },
  ]);
});

const checkProfile = (taxProfile: Profile | null, entries: TaxEntry[], kist_kap = false) =>
  berechne(2025, taxProfile, { angaben: { ...angaben, antraege: { kist_kap } } }, entries, [], keinKalender);

test("requesting church tax assessment alone never shortens the filing deadline", () => {
  const member = { ...profile, religion: [{ ab: "2020-01-01", code: "03" }] };
  const bank = certificate("bank", { ertraege_cent: 20_000, kapest_cent: 5_000, kist_cent: 450 });
  const voluntary = checkProfile(member, [bank]).vorschau.veranlagung;
  expect(voluntary).toMatchObject({ art: "antrag", gruende: [], frist: "2029-12-31" });
  expect(checkProfile(member, [bank], true).vorschau.veranlagung).toEqual(voluntary);
  expect(checkProfile(null, [], true).vorschau.veranlagung).toEqual(voluntary);
});

test("checks birth dates against the tax year and flags foreign residence", () => {
  const atYearEnd = { ...profile, person: { ...profile.person, geburtsdatum: "2025-12-31" } };
  const abroad = {
    ...profile,
    person: { ...profile.person, geburtsdatum: "2026-01-01" },
    adressen: [{ ...profile.adressen[0]!, staat: "Belgien" }],
  };
  expect(checkProfile(atYearEnd, [])).toMatchObject({ fehler: [], hinweise: [] });
  expect(checkProfile(abroad, [])).toMatchObject({
    fehler: [{ code: "geburtsdatum-zukunft", klasse: "B", ref: { profile: "person.geburtsdatum" } }],
    hinweise: [{ code: "adresse-ausland", klasse: "B", ref: { profile: "adressen.0.staat" } }],
  });
});

test("distinguishes full and partial church tax liability without changing the assessment type", () => {
  const fullYear = { ...profile, religion: [{ ab: "2020-01-01", code: "03" }] };
  const partial = { ...profile, religion: [...fullYear.religion, { ab: "2025-03-01", code: "11" }] };
  const wages = { ...salary, payload: { ...salary.payload, kist_cent: 0 } };
  const bank = certificate("bank", { ertraege_cent: 20_000, kapest_cent: 5_000 });
  const application = { code: "kap-kist-antrag", klasse: "B", ref: { angabe: "antraege.kist_kap" } };
  const full = checkProfile(fullYear, [wages, bank]);
  expect(full.hinweise).toMatchObject([
    { code: "religion-kist-fehlt", klasse: "B", ref: { profile: "religion" } },
    { ...application, text: expect.stringContaining("0 €") },
  ]);
  expect(full.vorschau.veranlagung.art).toBe("antrag");
  expect(checkProfile(partial, [wages, bank]).hinweise).toMatchObject([
    { ...application, text: expect.stringContaining("wann") },
  ]);
  expect(checkProfile(fullYear, [bank], true).hinweise).toEqual([]);
  expect(checkProfile(fullYear, [untaxed(20_000)]).hinweise).toEqual([]);
  expect(checkProfile(profile, [wages, bank]).hinweise).toEqual([]);

  const withheld = certificate("bank", { ...bank.payload, kist_cent: 450 });
  expect(checkProfile(fullYear, [withheld]).hinweise).toEqual([]);
  expect(checkProfile(partial, [bank], true).vorschau.veranlagung.art).toBe("antrag");
  expect(checkProfile({ ...profile, religion: [] }, [withheld], true).hinweise).toEqual([]);
  expect(checkProfile({ ...profile, religion: [{ ab: "2026-01-01", code: "11" }] }, [withheld], true).hinweise).toEqual(
    [],
  );
  expect(checkProfile(profile, [withheld], true).hinweise).toMatchObject([
    { code: "religion-kap-kist", klasse: "B", ref: { profile: "religion" } },
    { code: "kap-kist-antrag-ohne-pflicht", klasse: "B", ref: { angabe: "antraege.kist_kap" } },
  ]);
  expect(checkProfile(null, [withheld], true).hinweise).toEqual([]);
});

test("flags only known mismatches between domestic postcodes and tax offices", () => {
  const bavaria = { ...profile, bufa: "9101" };
  expect(checkProfile(bavaria, []).hinweise).toMatchObject([
    { code: "bufa-plz-bundesland", klasse: "B", ref: { profile: "bufa" } },
  ]);
  expect(checkProfile(profile, []).hinweise).toEqual([]);
  expect(checkProfile({ ...profile, bufa: "5938" }, []).hinweise).toEqual([]);
  expect(checkProfile({ ...bavaria, adressen: [{ ...profile.adressen[0]!, plz: "69434" }] }, []).hinweise).toEqual([]);
  expect(
    checkProfile({ ...bavaria, adressen: [{ ...profile.adressen[0]!, staat: "Belgien" }] }, []).hinweise,
  ).toMatchObject([{ code: "adresse-ausland" }]);
});

const noReligion = (ab: string) => ({ ab, code: "11" });

test.each(["5101", "9101", "2801", "1114", "3201"])(
  "applies religion changes from the following month for %s",
  (bufa) => {
    const months = (...religion: Profile["religion"]) => {
      const result = checkProfile({ ...profile, bufa, religion }, []);
      expect(result.fehler).toEqual([]);
      return result.eingaben.religion;
    };
    const catholic = { ab: "2025-01-01", code: "03" };
    const protestant = { ab: "2000-01-01", code: "02" };
    expect(months(catholic)).toEqual(Array(12).fill("03"));
    for (const day of ["01", "02", "31"]) {
      expect(months(catholic, noReligion(`2025-03-${day}`))).toEqual(["03", "03", "03", ...Array(9).fill("11")]);
    }
    expect(months(catholic, noReligion("2025-12-31"))).toEqual(Array(12).fill("03"));
    expect(months(protestant, noReligion("2024-12-31"))).toEqual(Array(12).fill("11"));
    expect(months(noReligion("2000-01-01"), { ab: "2025-01-15", code: "03" })).toEqual(["11", ...Array(11).fill("03")]);
    const converted = ["02", "02", "02", ...Array(9).fill("03")];
    expect(months(protestant, { ab: "2025-03-15", code: "03" })).toEqual(converted);
    const rejoin = { ab: "2025-03-20", code: "03" };
    expect(months(catholic, noReligion("2025-03-05"), rejoin)).toEqual(Array(12).fill("03"));
    expect(months(rejoin, protestant, noReligion("2025-03-05"))).toEqual(converted);
  },
);

test("asks once about church tax refunds on wage withholding until a positive refund is recorded", () => {
  const hintCode = "sa-kirchensteuer-erstattung";
  const hints = (...entries: TaxEntry[]) =>
    checkProfile(null, entries).hinweise.filter(({ code }) => code === hintCode);
  const refunded: TaxEntry<"sa.kirchensteuer"> = {
    ...meta,
    id: "refund",
    kind: "sa.kirchensteuer",
    payload: { betrag_cent: 1, richtung: "erstattet" },
  };
  expect(hints(salary, { ...salary, id: "other" })).toHaveLength(1);
  expect(hints({ ...salary, payload: { ...salary.payload, kist_cent: 0 } })).toBeEmpty();
  expect(hints(certificate("bank", { kapest_cent: 5000, kist_cent: 450 }))).toBeEmpty();
  expect(hints(salary, { ...refunded, payload: { ...refunded.payload, betrag_cent: 0 } })).toHaveLength(1);
  expect(hints(salary, { ...refunded, payload: { ...refunded.payload, richtung: "gezahlt" } })).toHaveLength(1);
  expect(hints(salary, refunded)).toBeEmpty();
});

test("previews net contributions and flags double counting and a church-tax refund surplus", () => {
  const paid: TaxEntry<"sa.kirchensteuer"> = {
    ...meta,
    id: "paid",
    kind: "sa.kirchensteuer",
    payload: { betrag_cent: 2000, richtung: "gezahlt" },
  };
  const refunded: TaxEntry<"sa.kirchensteuer"> = {
    ...paid,
    id: "refund",
    payload: { betrag_cent: 13_000, richtung: "erstattet" },
  };
  const insurance: TaxEntry<"vor.versicherung"> = {
    ...meta,
    id: "insurance",
    kind: "vor.versicherung",
    payload: { betrag_cent: 29_000, art: "bu" },
  };
  const { hinweise, vorschau } = calculate(2025, [salary, health, insurance, paid, refunded]);
  expect(hinweise.map(({ code }) => code)).toEqual(
    expect.arrayContaining(["vor-kv-doppelt", "sa-kirchensteuer-doppelt", "sa-kirchensteuer-erstattungsueberhang"]),
  );
  expect(vorschau.sa).toMatchObject({
    kistGezahltCent: 12_000,
    kistErstattetCent: 13_000,
    kistErstattungsueberhangCent: 1000,
  });
  expect(vorschau.vor).toEqual({
    altersvorsorgeCent: 0,
    basisKvPvCent: 169_600,
    sonstigeVorsorgeCent: 45_000,
    hoechstbetragCent: 190_000,
    abziehbarSonstigeCent: 20_400,
  });
  expect(
    calculate(2025, [
      { ...health, payload: { kv_basis_cent: 130_000, pv_cent: 30_000 } },
      { ...insurance, payload: { betrag_cent: 100_000, art: "unfall_haftpflicht_risiko" } },
    ]).vorschau.vor,
  ).toEqual({
    altersvorsorgeCent: 0,
    basisKvPvCent: 154_800,
    sonstigeVorsorgeCent: 100_000,
    hoechstbetragCent: 280_000,
    abziehbarSonstigeCent: 100_000,
  });
  expect(
    calculate(2025, [{ ...health, payload: { ...health.payload, pv_cent: 200_000 } }, insurance]).vorschau.vor,
  ).toMatchObject({ basisKvPvCent: 243_600, hoechstbetragCent: 190_000, abziehbarSonstigeCent: 0 });
  expect(
    calculate(2025, [
      salary,
      { ...health, payload: { ...health.payload, erstattet_mit_krankengeld_cent: 5_000 } },
      insurance,
    ]).vorschau.vor.basisKvPvCent,
  ).toBe(169_800);
});

test.each([
  [2022, 418_500, 368_280],
  [2025, 418_500, 418_500],
  [2022, 1_500_000, 910_066],
  [2025, 1_500_000, 1_434_400],
  [2026, 1_600_000, 1_482_600],
] as const)("previews the deductible pension contributions in %i for a share of %i", (jahr, share, deductible) => {
  const wages = { ...salary, payload: { ...salary.payload, rv_an_cent: share, rv_ag_cent: share } };
  expect(calculate(jahr, [wages]).vorschau.vor.altersvorsorgeCent).toBe(deductible);
});

test.each([
  [{ kv_basis_cent: 10_000, pv_cent: 0, erstattet_cent: 60_000 }, ["vor-kv-erstattungsueberhang"]],
  [{ kv_basis_cent: 60_000, pv_cent: 0, erstattet_cent: 10_000 }, []],
  [{ kv_basis_cent: 0, pv_cent: 0, zuschuss_cent: 10_000 }, []],
])("flags a health insurance refund surplus only when refunds exceed contributions: %p", (payload, codes) => {
  expect(calculate(2025, [{ ...health, payload }]).hinweise.map(({ code }) => code)).toEqual(codes);
});

test.each([
  [1, []],
  [2, ["steuerklasse-2"]],
  [3, ["steuerklasse"]],
  [5, ["steuerklasse"]],
])("names what class %i needs beyond a single assessment", (steuerklasse, codes) => {
  const wages = { ...salary, payload: { ...salary.payload, steuerklasse, kist_cent: 0 } };
  expect(calculate(2025, [wages]).hinweise.map(({ code }) => code)).toEqual(codes);
});

test("asks about missing absences without invalidating a checked year", () => {
  const summe = { ...fahrtKalender, ohneAbwesenheit: true };
  const result = calculate(2025, [route, home], [], summe);
  expect(result.fehler).toEqual([]);
  expect(result.hinweise.map(({ code }) => code)).toEqual(["kalender-ohne-abwesenheit"]);
  expect(eingabenSha256(2025, profile, angaben, [route], [], summe)).toBe(
    eingabenSha256(2025, profile, angaben, [route], [], fahrtKalender),
  );
});

test("flags existing complementary disclosures that lack the required text", () => {
  const year = { angaben: { ...angaben, ergaenzend: "vertieft" as const } };
  expect(berechne(2025, profile, year, [], [], keinKalender).fehler).toMatchObject([
    { code: "ergaenzend-text", ref: { angabe: "ergaenzend_text" } },
  ]);
});

test("matches each commute to its residence and hashes only the resulting periods", () => {
  const moved = {
    ...profile,
    adressen: [...profile.adressen, { ...profile.adressen[0]!, id: "old", bis: "2025-06-30" }],
  };
  const old = {
    ...route,
    id: "z",
    payload: { ...route.payload, wohnort_id: "old", km: 10, km_pkw: 10, km_oepnv: 0, km_sammel: 0 },
  };
  const summe = {
    ...kalender(2025, 5),
    strecken: [
      { staette_id: "office", wohnort_id: "old", von: "2025-06-27", bis: "2025-06-30", tage: 2 },
      { staette_id: "office", wohnort_id: "home", von: "2025-07-01", bis: "2025-07-03", tage: 3 },
    ],
  };
  const result = berechne(2025, moved, { angaben }, [route, old], [], summe);
  expect(result.fehler).toEqual([]);
  expect(result.eingaben.wege.map(({ id, payload }) => [id, payload.tage])).toEqual([
    ["z", 2],
    ["route", 3],
  ]);
  expect(result.vorschau.werbungskosten.wegeCent).toBe(2 * 300 + 3 * 4400);
  expect(calculate(2025, [old], [], summe).fehler).toContainEqual(
    expect.objectContaining({ code: "wohnort", klasse: "B", ref: { entryIds: ["z"] } }),
  );
  expect(calculate(2025, [route], [], summe).hinweise[0]?.text).toContain("27.06.–30.06.");
  expect(
    berechne(
      2025,
      moved,
      { angaben },
      [route, { ...route, id: "duplicate", payload: { ...route.payload, wohnort_id: "home" } }],
      [],
      summe,
    ).fehler.map((row) => row.code),
  ).toContain("wege-doppelt");
  expect(calculate(2025, [], [], { ...summe, strecken: [] }).hinweise).toContainEqual(
    expect.objectContaining({ ref: { profile: "adressen" } }),
  );
  const reordered = { ...moved, adressen: moved.adressen.toReversed() };
  const hash = eingabenSha256(2025, moved, angaben, [route], [], summe);
  expect(eingabenSha256(2025, reordered, angaben, [route], [], summe)).not.toBe(hash);
  const changedHistory = {
    ...moved,
    adressen: moved.adressen.map((row) => (row.bis ? { ...row, strasse: "Altweg" } : row)),
  };
  expect(eingabenSha256(2025, changedHistory, angaben, [route], [], summe)).toBe(hash);
  expect(eingabenSha256(2025, profile, angaben, [route], [], summe)).toBe(hash);
  expect(eingabenSha256(2025, moved, angaben, [route], [], kalender(2025, 5))).not.toBe(hash);
});
