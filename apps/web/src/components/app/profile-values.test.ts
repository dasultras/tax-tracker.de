import { expect, test } from "bun:test";
import type { Profile, ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import type { YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { berechne } from "@tax-tracker/shared/steuer/berechne";
import {
  fromReligionRows,
  profileSection,
  normalizeValues,
  ProfileValuesSchema,
  toProfileDraft,
  toProfileValues,
  toReligionRows,
  wohnortAmDatum,
  wohnortOptionen,
} from "./profile-values";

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
  adressen: [{ id: "home", strasse: "Hauptstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
  bufa: "5101",
  bank: { keine: true },
  religion: [],
  staetten: [],
};
const histories: Profile["religion"][] = [
  [],
  [{ ab: "2022-01-01", code: "11" }],
  [
    { ab: "2000-01-01", code: "03" },
    { ab: "2025-03-02", code: "11" },
  ],
  [
    { ab: "2000-01-01", code: "02" },
    { ab: "2024-12-31", code: "11" },
  ],
  [
    { ab: "2000-01-01", code: "03" },
    { ab: "2025-03-05", code: "11" },
    { ab: "2025-03-20", code: "03" },
  ],
  [
    { ab: "2000-01-01", code: "11" },
    { ab: "2025-01-15", code: "03" },
  ],
  [
    { ab: "2000-01-01", code: "02" },
    { ab: "2023-05-10", code: "11" },
    { ab: "2024-02-01", code: "11" },
  ],
  [
    { ab: "2000-01-01", code: "02" },
    { ab: "2022-06-01", code: "03" },
  ],
  [
    { ab: "2025-03-02", code: "11" },
    { ab: "2000-01-01", code: "03" },
  ],
  [
    { ab: "2025-03-01", code: "03" },
    { ab: "2025-03-01", code: "11" },
  ],
  [
    { ab: "2000-01-01", code: "03" },
    { ab: "2023-01-10", code: "11" },
    { ab: "2024-04-01", code: "02" },
    { ab: "2025-07-31", code: "11" },
  ],
];

const roundTrip = (religion: Profile["religion"]) => fromReligionRows(toReligionRows(religion));
const calculate = (religion: Profile["religion"], bufa: string, jahr: 2022 | 2023 | 2024 | 2025) => {
  const { eingaben, fehler, hinweise } = berechne(jahr, { ...profile, bufa, religion }, { angaben }, [], [], {
    fahrten: {},
    strecken: [],
    homeofficeTage: 0,
  });
  return { religion: eingaben.religion, fehler, hinweise };
};

test("maps an exit after a membership to the membership row and back", () => {
  expect(toReligionRows(histories[10]!)).toEqual([
    { ab: "2000-01-01", code: "03", austritt: "2023-01-10" },
    { ab: "2024-04-01", code: "02", austritt: "2025-07-31" },
  ]);
  expect(toReligionRows(histories[6]!)).toEqual([
    { ab: "2000-01-01", code: "02", austritt: "2023-05-10" },
    { ab: "2024-02-01", code: "11", austritt: null },
  ]);
  expect(toReligionRows(histories[5]!)).toEqual([
    { ab: "2000-01-01", code: "11", austritt: null },
    { ab: "2025-01-15", code: "03", austritt: null },
  ]);
});

test("round-trips stored religion histories without changing berechne", () => {
  for (const religion of histories) {
    expect(roundTrip(religion)).toEqual(religion.toSorted((a, b) => a.ab.localeCompare(b.ab)));
    for (const bufa of ["5101", "9101"])
      for (const jahr of [2022, 2023, 2024, 2025] as const)
        expect(calculate(roundTrip(religion), bufa, jahr)).toEqual(calculate(religion, bufa, jahr));
  }
});

test("sorts an exit entered after a later membership into place", () => {
  expect(
    fromReligionRows([
      { ab: "2024-04-01", code: "02", austritt: null },
      { ab: "2000-01-01", code: "03", austritt: "2023-01-10" },
    ]),
  ).toEqual([
    { ab: "2000-01-01", code: "03" },
    { ab: "2023-01-10", code: "11" },
    { ab: "2024-04-01", code: "02" },
  ]);
});

test("rejects an exit before the membership and an empty exit field", () => {
  const values = normalizeValues(
    toProfileValues({ person: {}, adressen: [{ id: "home" }], bank: { keine: true }, religion: [], staetten: [] }),
  );
  const withExit = (austritt: string) => ({ ...values, religion: [{ ab: "2020-05-01", code: "02", austritt }] });
  expect(ProfileValuesSchema.safeParse(withExit("2020-04-30")).error?.issues).toMatchObject([
    { path: ["religion", 0, "austritt"], message: "Der Austritt darf nicht vor „Gültig ab“ liegen." },
  ]);
  expect(ProfileValuesSchema.safeParse(withExit("")).error?.issues).toMatchObject([
    { path: ["religion", 0, "austritt"] },
  ]);
  expect(ProfileValuesSchema.safeParse(withExit("2020-05-01")).success).toBe(true);
});

test("rejects an exit that would land after a later membership", () => {
  const values = normalizeValues(
    toProfileValues({ person: {}, adressen: [{ id: "home" }], bank: { keine: true }, religion: [], staetten: [] }),
  );
  const religion = [
    { ab: "2020-01-01", code: "03", austritt: "2025-03-10" },
    { ab: "2025-02-01", code: "02", austritt: null },
  ];
  expect(ProfileValuesSchema.safeParse({ ...values, religion }).error?.issues).toMatchObject([
    { path: ["religion", 0, "austritt"] },
  ]);
  const rejoined = [
    { ab: "2020-01-01", code: "03", austritt: "2025-03-10" },
    { ab: "2025-03-10", code: "02", austritt: null },
  ];
  expect(ProfileValuesSchema.safeParse({ ...values, religion: rejoined }).success).toBe(true);
  expect(toReligionRows(fromReligionRows(rejoined))).toEqual(rejoined);
});

test("treats a cleared birth date, office and KI name as unset", () => {
  const draft: ProfileDraft = {
    person: { vorname: "Erika", geburtsdatum: "" },
    adressen: [{ id: "home" }],
    bufa: "",
    bank: { keine: false },
    religion: [],
    staetten: [{ id: "s1", label: "Werk", strasse: "Werkstraße 1", plz: "46535", ort: "Dinslaken", ki_name: "" }],
  };
  const values = toProfileValues({ ...draft, person: {}, bufa: undefined });
  expect(values.person.geburtsdatum).toBe("");
  expect(values.bufa).toBe("");
  const normalized = normalizeValues(toProfileValues(draft));
  expect(normalized.person.geburtsdatum).toBeUndefined();
  expect(normalized.bufa).toBeUndefined();
  expect(normalized.staetten[0]?.ki_name).toBeUndefined();
  expect(ProfileValuesSchema.safeParse(normalized).success).toBe(true);
});

test("matches the home option active on a given date", () => {
  const options = wohnortOptionen([
    { id: "home", ort: "Duisburg" },
    { id: "alt-1", ort: "Dinslaken", bis: "2025-06-15" },
  ]);
  expect(wohnortAmDatum(options, "2025-01-08")).toBe("alt-1");
  expect(wohnortAmDatum(options, "2025-06-15")).toBe("alt-1");
  expect(wohnortAmDatum(options, "2025-06-16")).toBe("home");
  expect(wohnortAmDatum(options, undefined)).toBe("home");
  expect(wohnortAmDatum(options.slice(0, 1), "2025-01-08")).toBe("alt-1");
  expect(wohnortAmDatum(options.slice(1), "2025-01-08")).toBeUndefined();
  const sameTown = wohnortOptionen([
    { id: "a", ort: "Berlin" },
    { id: "b", ort: "Berlin", bis: "2024-02-29" },
  ]);
  expect(sameTown.map((home) => home.name)).toEqual(["Berlin", "Berlin"]);
  expect(sameTown.map((home) => home.label)).toEqual(["Berlin (bis 29.02.2024)", "Berlin (aktuell)"]);
  const draft = normalizeValues(toProfileValues({ ...profile, adressen: [{ id: "now", von: "", bis: "" }] }));
  expect(draft.adressen).toEqual([{ id: "now" }]);
  expect(ProfileValuesSchema.safeParse({ ...draft, adressen: [{ id: "one" }, { id: "two" }] }).success).toBe(false);
});

test("maps correction paths to the section containing the field", () => {
  expect(profileSection("telefon")).toBe("person");
  expect(profileSection("adresse.strasse")).toBe("adressen");
  expect(profileSection("adressen.1.plz")).toBe("adressen");
  expect(profileSection("stnr13")).toBe("bufa");
  expect(profileSection("bank.iban_ausland")).toBe("bank");
  expect(profileSection("staetten.0.von")).toBe("staetten");
});

test("preserves both existing account numbers when editing a profile", () => {
  const bank = { keine: false, iban: "DE89370400440532013000", iban_ausland: "AT611904300234573201" };
  const values = toProfileValues({ ...profile, bank });
  expect(toProfileDraft(normalizeValues(values)).bank).toEqual(bank);
});
