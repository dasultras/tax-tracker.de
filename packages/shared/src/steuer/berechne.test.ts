import { expect, test } from "bun:test";
import type { Profile } from "../contracts/profile";
import type { YearAngaben } from "../contracts/tax-year";
import { berechne, eingabenSha256, foreignTaxHinweis, type TaxEntry } from "./berechne";
import type { SupportedTaxYear } from "./jahreswerte";

const angaben: YearAngaben = {
  beruf: "IT",
  antraege: {},
  elstam_freibetrag: false,
  ergaenzend: "keine",
  belege_nachgereicht: false,
  kap: { guenstiger: false, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};
const profile: Profile = {
  person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
  adresse: { strasse: "Hauptstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" },
  bufa: "5101",
  bank: { keine: true },
  religion: [{ ab: "2022-01-01", code: "11" }],
  staetten: [{ id: "office", label: "Büro", strasse: "Beispielweg", plz: "46535", ort: "Dinslaken" }],
};
const meta = { titel: "Test", herkunft: "nutzer", via: "test" } as const;
const device: TaxEntry<"n.arbeitsmittel"> = {
  ...meta,
  id: "device",
  kind: "n.arbeitsmittel",
  datum: "2022-10-01",
  payload: { betrag_cent: 360_001, ust_pct: 19, beruflicher_anteil_pct: 100 },
};
const route: TaxEntry<"n.wege"> = {
  ...meta,
  id: "route",
  kind: "n.wege",
  payload: {
    staette_id: "office",
    von: "2025-01-01",
    bis: "2025-12-31",
    tage: 200,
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
  payload: { tage: 121 },
};

function calculate(jahr: SupportedTaxYear, entries: TaxEntry[], equipment: TaxEntry<"n.arbeitsmittel">[] = []) {
  return berechne(jahr, profile, { angaben }, entries, equipment);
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
  const nextCent = { ...gwg, payload: { ...gwg.payload, betrag_cent: 95_201 } };
  expect(calculate(2022, [], [nextCent]).vorschau.werbungskosten.arbeitsmittelCent).toBe(7933);
});

test("caps only non-car km, applies the 21 km band and compares public transport with its share of the allowance", () => {
  const byCarAndOther = calculate(2025, [route]).vorschau;
  expect(byCarAndOther.werbungskosten.wegeCent).toBe(1_108_000);
  const twoRoutes = calculate(2025, [
    route,
    {
      ...route,
      id: "another",
      payload: { ...route.payload, tage: 100 },
    },
  ]).vorschau;
  expect(twoRoutes.werbungskosten.wegeCent).toBe(1_542_000);
  const actual = calculate(2025, [{ ...route, payload: { ...route.payload, oepnv_kosten_cent: 300_000 } }]).vorschau;
  expect(actual.werbungskosten.wegeCent).toBe(1_256_000);
  expect(actual.mobilitaetspraemie).toEqual({ antrag: true, maximalCent: 138_320 });
  expect(
    calculate(2022, [{ ...route, payload: { ...route.payload, km: 20, km_pkw: 20, km_oepnv: 0, km_sammel: 0 } }])
      .vorschau.mobilitaetspraemie,
  ).toEqual({ antrag: false, maximalCent: 0 });
});

test("derives 2022 and 2023+ homeoffice, travel and meal rates", () => {
  const entries = [
    { ...home, payload: { tage: 211, kein_anderer_arbeitsplatz: true } },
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
    {
      ...meta,
      id: "meals",
      kind: "n.verpflegung",
      payload: { tage_8h: 1, tage_anab: 2, tage_24h: 1, kuerzung_cent: 500, erstattung_cent: 300 },
    },
  ] satisfies TaxEntry[];
  expect(calculate(2022, entries).vorschau.werbungskosten).toMatchObject({
    homeofficeCent: 60_000,
    reisenCent: 5200,
    verpflegungCent: 6200,
  });
  const future = calculate(2023, entries);
  expect(future.vorschau.werbungskosten.homeofficeCent).toBe(126_000);
  expect(future.eingaben.hoOhne.map(({ id }) => id)).toEqual(["home"]);
});

test("returns server plausibilities and handles leap years", () => {
  const work = { ...route, payload: { ...route.payload, tage: 244, km: 151 } };
  const entries: TaxEntry[] = [
    work,
    { ...home, payload: { tage: 122 } },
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
  const result = calculate(2022, entries);
  expect(result.fehler.map(({ code }) => code)).toEqual(["kalendertage", "wege-km", "homeoffice-2022"]);
  expect(result.hinweise.map(({ code }) => code)).toEqual(["steuerklasse", "religion-kist", "offen"]);
  expect(calculate(2024, entries).fehler.map(({ code }) => code)).toEqual(["wege-km"]);
  expect(
    calculate(2025, [work, { ...home, payload: { tage: 122, kein_anderer_arbeitsplatz: true } }]).fehler.map(
      ({ code }) => code,
    ),
  ).toEqual(["wege-km"]);
  expect(foreignTaxHinweis(400, 100, ["kap"])).toBeUndefined();
  expect(foreignTaxHinweis(400, 101, ["kap"])).toMatchObject({ code: "E1905101", ref: { entryIds: ["kap"] } });
});

test("hashes canonical tax input and invalidates after a profile, year or cross-year equipment change", () => {
  const hash = eingabenSha256(2025, profile, angaben, [route, home], [device]);
  const { bufa, ...rest } = profile;
  expect(eingabenSha256(2025, { ...rest, bufa }, angaben, [home, route], [device])).toBe(hash);
  expect(eingabenSha256(2025, { ...profile, telefon: "012345" }, angaben, [route, home], [device])).not.toBe(hash);
  expect(eingabenSha256(2025, profile, { ...angaben, beruf: "Entwicklung" }, [route, home], [device])).not.toBe(hash);
  expect(eingabenSha256(2025, profile, angaben, [route, home], [{ ...device, datum: "2022-11-01" }])).not.toBe(hash);
});
