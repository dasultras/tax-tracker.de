import { afterAll, beforeAll, expect, test } from "bun:test";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { database } from "../db";
import {
  addAusnahme,
  addRegel,
  deleteAusnahme,
  deleteRegel,
  getKalender,
  endRegel,
  getKalenderUebersicht,
  replaceAusnahme,
} from "./kalender";
import { readProfile, saveProfile } from "./profile";
import { insertTaxYear, submittingTaxYears } from "./tax-years";

const owner = "kalender-owner";
const other = "kalender-other";

beforeAll(() => {
  migrateDatabase(database);
  for (const id of [owner, other]) {
    database.$client.run("insert into user (id, name, email) values (?, 'Test', ?)", [id, `${id}@example.com`]);
  }
  saveProfile(owner, {
    person: {},
    adressen: [{ id: "home" }],
    bufa: "5101",
    bank: { keine: true },
    religion: [],
    staetten: [{ id: "werk", label: "Werk", strasse: "Werkweg 1", plz: "46535", ort: "Dinslaken", von: "2025-01-01" }],
  });
});

afterAll(() => {
  database.$client.run("delete from tax_years where user_id = ?", [owner]);
  database.$client.run("delete from user where id in (?, ?)", [owner, other]);
});

test("derives Fahrtage from rules, NRW holidays and exceptions per user", () => {
  const regel = addRegel(owner, {
    art: "fahrt",
    staette_id: "werk",
    wochentage: [1, 2, 3, 4, 5],
    alle_n_wochen: 1,
    ab: "2025-01-01",
  });
  const { summe, feiertage, tage } = getKalender(owner, 2025);
  expect(feiertage).toContainEqual({ datum: "2025-06-19", name: "Fronleichnam" });
  expect(tage.find(({ datum }) => datum === "2025-06-19")?.art).toBe("feiertag");
  const commute = { von: "2025-01-02", bis: "2025-12-31", tage: 251 };
  expect(summe.fahrten).toEqual({ werk: commute });
  const next = getKalender(owner, 2026);
  expect(next.feiertage).toContainEqual({ datum: "2026-06-04", name: "Fronleichnam" });
  expect(next.tage.find(({ datum }) => datum === "2026-04-06")?.art).toBe("feiertag");
  expect(next.summe.fahrten.werk?.tage).toBe(253);

  expect(summe.strecken).toEqual([{ ...commute, staette_id: "werk", wohnort_id: "home" }]);
  const urlaub = addAusnahme(owner, { art: "urlaub", ab: "2025-08-04", bis: "2025-08-15" });
  expect(getKalender(owner, 2025).summe.fahrten.werk?.tage).toBe(241);
  expect(getKalenderUebersicht(database, other, 2025, readProfile(database, other))).toEqual({
    jahr: 2025,
    regeln: [],
    ausnahmen: [],
    fahrten: {},
    strecken: [],
    homeofficeTage: 0,
  });
  expect(() => deleteAusnahme(other, urlaub.id)).toThrow("Die Ausnahme gibt es nicht.");

  deleteAusnahme(owner, urlaub.id);
  deleteRegel(owner, regel.id);
  expect(getKalender(owner, 2025).summe).toEqual({ fahrten: {}, strecken: [], homeofficeTage: 0 });
});

test("replaces an exception in place and keeps Fahrten inside the employment period", () => {
  const krank = addAusnahme(owner, { art: "krank", ab: "2025-03-03", bis: "2025-03-03" });
  const fahrt = { art: "fahrt", staette_id: "werk", ab: "2025-03-03", bis: "2025-03-03" } as const;
  expect(replaceAusnahme(owner, krank.id, fahrt)).toEqual({ ...fahrt, id: krank.id });
  expect(getKalender(owner, 2025).ausnahmen).toEqual([{ ...fahrt, id: krank.id }]);
  expect(() => replaceAusnahme(owner, "fehlt", fahrt)).toThrow("Die Ausnahme gibt es nicht.");
  expect(() => addAusnahme(owner, { ...fahrt, ab: "2024-12-31" })).toThrow(
    "Die Fahrt liegt außerhalb des Beschäftigungszeitraums der Tätigkeitsstätte.",
  );
  deleteAusnahme(owner, krank.id);
});

test("lets the last saved of overlapping exceptions win", () => {
  const ids = [
    addAusnahme(owner, { art: "krank", ab: "2025-05-05", bis: "2025-05-05" }).id,
    addAusnahme(owner, { art: "homeoffice", ab: "2025-05-05", bis: "2025-05-05" }).id,
  ];
  database.$client.run("update kalender_ausnahmen set created_at = 0 where user_id = ?", [owner]);
  expect(getKalender(owner, 2025).tage.find(({ datum }) => datum === "2025-05-05")?.art).toBe("homeoffice");
  for (const id of ids) deleteAusnahme(owner, id);
});

test("rejects unsupported years", () => {
  expect(() => getKalender(owner, 9999)).toThrow("Wähle ein unterstütztes Steuerjahr.");
});

test("rejects rules for an unknown Tätigkeitsstätte", () => {
  expect(() =>
    addRegel(owner, { art: "fahrt", staette_id: "fremd", wochentage: [1], alle_n_wochen: 1, ab: "2025-01-01" }),
  ).toThrow("Die Tätigkeitsstätte gibt es im Profil nicht.");
  expect(() =>
    addRegel(owner, { art: "homeoffice", staette_id: "werk", wochentage: [1], alle_n_wochen: 1, ab: "2025-01-01" }),
  ).toThrow("Ungültige Angaben für die Regel.");
});

test("keeps the calendar of a year in transmission read-only", () => {
  const year = insertTaxYear(database, owner, 2024);
  const offen = addRegel(owner, { art: "homeoffice", wochentage: [4], alle_n_wochen: 1, ab: "2024-01-04" });
  const krank = addAusnahme(owner, { art: "krank", ab: "2024-02-05", bis: "2024-02-05" });
  submittingTaxYears.add(year.id);
  try {
    const locked = "Für dieses Steuerjahr läuft bereits eine Übermittlung.";
    expect(() => addAusnahme(owner, { art: "krank", ab: "2024-12-30", bis: "2025-01-03" })).toThrow(locked);
    expect(() => addRegel(owner, { art: "homeoffice", wochentage: [5], alle_n_wochen: 1, ab: "2023-01-01" })).toThrow(
      locked,
    );
    expect(addRegel(owner, { art: "homeoffice", wochentage: [5], alle_n_wochen: 1, ab: "2025-01-01" }).art).toBe(
      "homeoffice",
    );
    expect(() => deleteRegel(owner, offen.id)).toThrow(locked);
    expect(() => deleteAusnahme(owner, krank.id)).toThrow(locked);
    expect(() => endRegel(owner, offen.id, { bis: "2024-06-30" })).toThrow(locked);
    expect(endRegel(owner, offen.id, { bis: "2024-12-31" })).toMatchObject({ bis: "2024-12-31" });
    expect(() => endRegel(owner, offen.id, { bis: "2025-01-31" })).toThrow(
      "Das Ende muss nach dem Start und vor dem bisherigen Ende liegen.",
    );
    const urlaub = addAusnahme(owner, { art: "urlaub", ab: "2025-02-03", bis: "2025-02-07" });
    expect(() => replaceAusnahme(owner, urlaub.id, { art: "urlaub", ab: "2024-12-30", bis: "2025-01-03" })).toThrow(
      locked,
    );
  } finally {
    submittingTaxYears.delete(year.id);
  }
});
