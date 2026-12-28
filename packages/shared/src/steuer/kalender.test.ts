import { expect, test } from "bun:test";
import type { GespeicherteRegel } from "../contracts/kalender";
import {
  wohnortHinweis,
  wohnortZeitraeume,
  pendlerStreckenImJahr,
  kalenderSumme,
  kalenderTage,
  type KalenderEingaben,
} from "./kalender";

const fahrt: GespeicherteRegel = {
  id: "fahrt",
  art: "fahrt",
  staette_id: "werk",
  wochentage: [1, 2, 3],
  alle_n_wochen: 1,
  ab: "2025-01-01",
};
const homeoffice: GespeicherteRegel = {
  id: "ho",
  art: "homeoffice",
  wochentage: [1, 2, 3, 4, 5],
  alle_n_wochen: 1,
  ab: "2025-01-01",
};
const eingaben: KalenderEingaben = {
  staetten: [{ id: "werk", von: "2025-01-01", bis: "2025-06-30" }],
  regeln: [fahrt, homeoffice],
  ausnahmen: [],
  feiertage: new Set(["2025-01-01", "2025-04-21"]),
};
const art = (tage: ReturnType<typeof kalenderTage>, datum: string) => tage.find((tag) => tag.datum === datum);

test("lets exceptions beat holidays, holidays beat rules and Fahrt beat Homeoffice", () => {
  const tage = kalenderTage(2025, {
    ...eingaben,
    ausnahmen: [{ id: "urlaub", art: "urlaub", ab: "2025-04-21", bis: "2025-04-25" }],
  });
  expect(tage).toHaveLength(365);
  expect(art(tage, "2025-01-01")).toEqual({ datum: "2025-01-01", art: "feiertag" });
  expect(art(tage, "2025-01-06")).toEqual({ datum: "2025-01-06", art: "fahrt", staette_id: "werk", regel_id: "fahrt" });
  expect(art(tage, "2025-01-09")).toEqual({ datum: "2025-01-09", art: "homeoffice", regel_id: "ho" });
  expect(art(tage, "2025-01-11")).toEqual({ datum: "2025-01-11", art: "frei" });
  expect(art(tage, "2025-04-21")).toMatchObject({ art: "urlaub", ausnahme_id: "urlaub" });
});

test("limits Fahrt rules to the employment period and repeats every n weeks from the start", () => {
  const tage = kalenderTage(2025, { ...eingaben, regeln: [{ ...fahrt, alle_n_wochen: 2, ab: "2025-01-06" }] });
  expect(art(tage, "2025-01-06")?.art).toBe("fahrt");
  expect(art(tage, "2025-01-13")?.art).toBe("frei");
  expect(art(tage, "2025-01-20")?.art).toBe("fahrt");
  expect(art(tage, "2025-07-07")?.art).toBe("frei");
  const spaet = kalenderTage(2025, {
    ...eingaben,
    regeln: [],
    ausnahmen: [{ id: "spaet", art: "fahrt", staette_id: "werk", ab: "2025-06-30", bis: "2025-07-01" }],
  });
  expect(art(spaet, "2025-06-30")?.art).toBe("fahrt");
  expect(art(spaet, "2025-07-01")?.art).toBe("frei");
});

test("sums Fahrtage per Stätte with their first and last day, and Homeoffice days", () => {
  const summe = kalenderSumme(
    kalenderTage(2024, {
      wohnorte: [{ id: "now" }],
      staetten: [{ id: "werk", von: "2020-01-01" }],
      regeln: [{ ...fahrt, wochentage: [1], ab: "2024-03-01", bis: "2024-03-31" }],
      ausnahmen: [{ id: "ho-tag", art: "homeoffice", ab: "2024-03-11", bis: "2024-03-11" }],
      feiertage: new Set(),
    }),
  );
  expect(kalenderSumme([{ datum: "2025-01-02", art: "fahrt", staette_id: "constructor" }]).fahrten).toEqual({
    constructor: { von: "2025-01-02", bis: "2025-01-02", tage: 1 },
  });
  expect(kalenderSumme([]).fahrten.constructor).toBeUndefined();
  expect(summe).toEqual({
    strecken: [{ staette_id: "werk", wohnort_id: "now", von: "2024-03-04", bis: "2024-03-25", tage: 3 }],
    fahrten: { werk: { von: "2024-03-04", bis: "2024-03-25", tage: 3 } },
    homeofficeTage: 1,
  });
});

const day = { id: "x", ab: "2025-07-01", bis: "2025-07-01" };
test.each<[Partial<KalenderEingaben>, true | undefined]>([
  [{}, true],
  [{ ausnahmen: [{ ...day, art: "dienstreise" }] }, true],
  [{ ausnahmen: [{ ...day, art: "urlaub" }] }, undefined],
  [{ ausnahmen: [{ ...day, art: "krank" }] }, undefined],
  [{ regeln: [{ ...homeoffice, ab: "2025-02-01" }] }, undefined],
  [{ regeln: [{ ...homeoffice, bis: "2025-11-30" }] }, undefined],
])("notes a year of rules without vacation or sick days: %j", (changes, expected) => {
  expect(kalenderSumme(kalenderTage(2025, { ...eingaben, ...changes })).ohneAbwesenheit).toBe(expected);
});

test("intersects unsorted moves and employment periods, including leap days", () => {
  const homes = [{ id: "old", bis: "2025-03-31" }, { id: "now" }, { id: "first", bis: "2024-02-29" }];
  expect(wohnortZeitraeume(homes)).toEqual([
    { id: "first", bis: "2024-02-29" },
    { id: "old", von: "2024-03-01", bis: "2025-03-31" },
    { id: "now", von: "2025-04-01" },
  ]);
  expect(pendlerStreckenImJahr(2025, [{ id: "new", von: "2025-07-01" }, ...eingaben.staetten], homes)).toEqual([
    { staette_id: "werk", wohnort_id: "old", von: "2025-01-01", bis: "2025-03-31" },
    { staette_id: "werk", wohnort_id: "now", von: "2025-04-01", bis: "2025-06-30" },
    { staette_id: "new", wohnort_id: "now", von: "2025-07-01", bis: "2025-12-31" },
  ]);
  const tage = kalenderTage(2025, {
    ...eingaben,
    wohnorte: homes,
    regeln: [{ ...fahrt, ab: "2025-03-31", bis: "2025-04-01" }],
    ausnahmen: [{ id: "extra", art: "fahrt", staette_id: "werk", ab: "2025-03-30", bis: "2025-03-30" }],
  });
  expect(art(tage, "2025-01-01")).not.toHaveProperty("wohnort_id");
  expect(kalenderSumme(tage)).toEqual({
    fahrten: { werk: { von: "2025-03-30", bis: "2025-04-01", tage: 3 } },
    strecken: [
      { staette_id: "werk", wohnort_id: "old", von: "2025-03-30", bis: "2025-03-31", tage: 2 },
      { staette_id: "werk", wohnort_id: "now", von: "2025-04-01", bis: "2025-04-01", tage: 1 },
    ],
    homeofficeTage: 0,
  });
});

test("keeps unassigned trips in workplace totals only", () => {
  const wohnorte = [
    { id: "now", von: "2025-01-08" },
    { id: "old", von: "2025-01-07", bis: "2025-01-07" },
  ];
  const sum = kalenderSumme(
    kalenderTage(2025, { ...eingaben, wohnorte, regeln: [{ ...fahrt, ab: "2025-01-06", bis: "2025-01-08" }] }),
  );
  expect(sum.fahrten.werk?.tage).toBe(3);
  expect(wohnortHinweis(sum)).toBe("Für 1 Fahrtag fehlt ein Wohnort im Profil.");
  expect(wohnortHinweis({ ...sum, strecken: [] })).toBe("Für 3 Fahrtage fehlt ein Wohnort im Profil.");
  expect(sum.strecken.map((s) => [s.wohnort_id, s.tage])).toEqual([
    ["old", 1],
    ["now", 1],
  ]);
  expect(wohnortZeitraeume([{ id: "now" }, { id: "old", bis: "9999-12-31" }])).toEqual([
    { id: "old", bis: "9999-12-31" },
  ]);
});
