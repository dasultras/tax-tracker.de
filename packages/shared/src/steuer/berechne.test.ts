import { expect, test } from "bun:test";
import type { Profile } from "../contracts/profile";
import type { YearAngaben } from "../contracts/tax-year";
import { berechne, eingabenSha256, type TaxEntry } from "./berechne";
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
  payload: { betrag_cent: 360_001, ust_pct: 19, beruflicher_anteil_pct: 100, nutzungsdauer_jahre: 3 },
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

test("excludes Sammelbeförderung, caps non-car km and compares transit costs against total annual allowance", () => {
  const mixed: TaxEntry<"n.wege"> = {
    ...route,
    payload: {
      staette_id: "office",
      von: "2025-01-01",
      bis: "2025-12-31",
      tage: 100,
      km: 30,
      km_pkw: 10,
      km_sammel: 0,
      km_oepnv: 20,
      oepnv_kosten_cent: 80_000,
    },
  };
  expect(calculate(2025, [mixed]).vorschau.werbungskosten.wegeCent).toBe(98_000);
  expect(
    calculate(2025, [{ ...mixed, payload: { ...mixed.payload, oepnv_kosten_cent: 120_000 } }]).vorschau.werbungskosten
      .wegeCent,
  ).toBe(120_000);

  // Sammelbeförderung yields zero allowance and does not trigger Mobilitätsprämie.
  const sharedOnly: TaxEntry<"n.wege"> = {
    ...route,
    payload: {
      staette_id: "office",
      von: "2025-01-01",
      bis: "2025-12-31",
      tage: 100,
      km: 30,
      km_pkw: 0,
      km_sammel: 30,
      km_oepnv: 0,
    },
  };
  expect(calculate(2025, [sharedOnly]).vorschau.werbungskosten.wegeCent).toBe(0);
  expect(calculate(2025, [sharedOnly]).vorschau.mobilitaetspraemie).toEqual({ antrag: false, maximalCent: 0 });

  const byCarAndOther = calculate(2025, [route]).vorschau;
  // eligible = 100 km pkw + 20 km oepnv (30 km sammel excluded): car = 7280 €, other = 1520 € (under 4500 € cap)
  expect(byCarAndOther.werbungskosten.wegeCent).toBe(880_000);
  const twoRoutes = calculate(2025, [
    { ...route, payload: { ...route.payload, km_pkw: 0, km_sammel: 0, km_oepnv: 150 } },
  ]).vorschau;
  // pure non-car capped at 4500 €
  expect(twoRoutes.werbungskosten.wegeCent).toBe(450_000);
  expect(byCarAndOther.mobilitaetspraemie).toEqual({ antrag: true, maximalCent: 105_980 });
  expect(
    calculate(2022, [
      {
        ...route,
        payload: {
          ...route.payload,
          von: "2022-01-01",
          bis: "2022-12-31",
          km: 20,
          km_pkw: 20,
          km_oepnv: 0,
          km_sammel: 0,
        },
      },
    ]).vorschau.mobilitaetspraemie,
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
    { ...meta, id: "company-car", kind: "n.reise", payload: { tage: 2, firmenwagen: true, uebernachtung_cent: 500 } },
    {
      ...meta,
      id: "meals",
      kind: "n.verpflegung",
      payload: { tage_8h: 1, tage_anab: 2, tage_24h: 1, kuerzung_cent: 500, erstattung_cent: 300 },
    },
  ] satisfies TaxEntry[];
  expect(calculate(2022, entries).vorschau.werbungskosten).toMatchObject({
    homeofficeCent: 60_000,
    reisenCent: 5700,
    verpflegungCent: 6200,
  });
  // Defense-in-depth: even if legacy stored data had firmenwagen + fahrtkosten_cent, tripFare yields 0.
  expect(
    calculate(2025, [
      {
        ...meta,
        id: "legacy-company-car",
        kind: "n.reise",
        payload: { tage: 1, firmenwagen: true, fahrtkosten_cent: 10_000 } as unknown as TaxEntry<"n.reise">["payload"],
      },
    ]).vorschau.werbungskosten.reisenCent,
  ).toBe(0);
  const future = calculate(2023, entries);
  expect(future.vorschau.werbungskosten.homeofficeCent).toBe(126_000);
  expect(future.eingaben.hoOhne.map(({ id }) => id)).toEqual(["home"]);
});

test("returns server plausibilities and handles leap years, 2022 homeoffice flag and commute period", () => {
  const work = (jahr: SupportedTaxYear) => ({
    ...route,
    payload: { ...route.payload, von: `${jahr}-01-01`, bis: `${jahr}-12-31`, tage: 244, km: 151 },
  });
  const baseEntries = (jahr: SupportedTaxYear): TaxEntry[] => [
    work(jahr),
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
  const result = calculate(2022, baseEntries(2022));
  expect(result.fehler.map(({ code }) => code)).toEqual(["kalendertage", "wege-km", "homeoffice-2022"]);
  expect(result.hinweise.map(({ code }) => code)).toEqual(["steuerklasse", "religion-kist", "offen"]);
  expect(
    calculate(2022, [
      { ...route, payload: { ...route.payload, von: "2022-01-01", bis: "2022-12-31", tage: 250 } },
      { ...home, payload: { tage: 120, kein_anderer_arbeitsplatz: true } },
    ]).fehler.map(({ code }) => code),
  ).toEqual(["kalendertage"]);
  expect(calculate(2022, [route]).fehler.map(({ code }) => code)).toEqual(["wege-zeitraum"]);
  expect(calculate(2024, baseEntries(2024)).fehler.map(({ code }) => code)).toEqual(["wege-km"]);
  expect(
    calculate(2025, [work(2025), { ...home, payload: { tage: 122, kein_anderer_arbeitsplatz: true } }]).fehler.map(
      ({ code }) => code,
    ),
  ).toEqual(["wege-km"]);
});

test("hashes canonical tax input and invalidates after a profile, year or cross-year equipment change", () => {
  const hash = eingabenSha256(2025, profile, angaben, [route, home], [device]);
  const { bufa, ...rest } = profile;
  expect(eingabenSha256(2025, { ...rest, bufa }, angaben, [home, route], [device])).toBe(hash);
  expect(eingabenSha256(2025, { ...profile, telefon: "012345" }, angaben, [route, home], [device])).not.toBe(hash);
  expect(eingabenSha256(2025, profile, { ...angaben, beruf: "Entwicklung" }, [route, home], [device])).not.toBe(hash);
  expect(eingabenSha256(2025, profile, angaben, [route, home], [{ ...device, datum: "2022-11-01" }])).not.toBe(hash);
});
