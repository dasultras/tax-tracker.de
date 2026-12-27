import {
  AusnahmeSchema,
  type Ausnahme,
  RegelEndeSchema,
  TagesregelSchema,
  type GespeicherteAusnahme,
  type GespeicherteRegel,
} from "@tax-tracker/shared/contracts/kalender";
import type { ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { kalenderAusnahmen, kalenderRegeln } from "@tax-tracker/shared/db/schema";
import { bundeslandAusBufa } from "@tax-tracker/shared/steuer/bundesland";
import { kalenderSumme, kalenderTage, type KalenderSumme } from "@tax-tracker/shared/steuer/kalender";
import Holidays from "date-holidays";
import { database } from "../db";
import { readProfile, type ProfileSnapshot } from "./profile";
import { assertTaxYearWritable, findTaxYear, TaxYearError } from "./tax-years";

type KalenderReader = Pick<typeof database, "query">;

export function feiertage(jahr: number, bufa: string | undefined): { datum: string; name: string }[] {
  const land = bundeslandAusBufa(bufa);
  if (!land) return [];
  return new Holidays("DE", land)
    .getHolidays(jahr)
    .filter(({ type }) => type === "public")
    .map(({ date, name }) => ({ datum: date.slice(0, 10), name }));
}

function readKalender(db: KalenderReader, userId: string) {
  const regeln: GespeicherteRegel[] = db.query.kalenderRegeln
    .findMany({ where: (row, { eq: equals }) => equals(row.userId, userId), orderBy: (_, { sql }) => [sql`rowid`] })
    .sync()
    .map(({ id, regel }) => ({ ...regel, id }));
  const ausnahmen: GespeicherteAusnahme[] = db.query.kalenderAusnahmen
    .findMany({ where: (row, { eq: equals }) => equals(row.userId, userId), orderBy: (_, { sql }) => [sql`rowid`] })
    .sync()
    .map(({ id, ausnahme }) => ({ ...ausnahme, id }));
  return { regeln, ausnahmen };
}

function tageFuer(db: KalenderReader, userId: string, jahr: number, { profile }: ProfileSnapshot) {
  const kalender = readKalender(db, userId);
  const tage = kalenderTage(jahr, {
    ...kalender,
    wohnorte: profile?.adressen,
    staetten: profile?.staetten ?? [],
    feiertage: new Set(feiertage(jahr, profile?.bufa).map(({ datum }) => datum)),
  });
  return { ...kalender, tage };
}

export function kalenderSummeFuer(
  db: KalenderReader,
  userId: string,
  jahr: number,
  snapshot: ProfileSnapshot,
): KalenderSumme {
  return kalenderSumme(tageFuer(db, userId, jahr, snapshot).tage);
}

export function getKalender(userId: string, jahr: number) {
  return database.transaction((tx) => {
    const year = findTaxYear(tx, userId, jahr);
    const profile = readProfile(tx, userId, year?.id);
    const kalender = tageFuer(tx, userId, jahr, profile);
    return { ...kalender, summe: kalenderSumme(kalender.tage), feiertage: feiertage(jahr, profile.profile?.bufa) };
  });
}

// INVARIANT: the Bundesland behind holidays is Class B, so the KI only sees rules, exceptions and totals.
export function getKalenderUebersicht(db: KalenderReader, userId: string, jahr: number, snapshot: ProfileSnapshot) {
  const { regeln, ausnahmen, tage } = tageFuer(db, userId, jahr, snapshot);
  return { jahr, regeln, ausnahmen, ...kalenderSumme(tage) };
}

function assertJahreWritable(db: KalenderReader, userId: string, von: number, bis: number): void {
  const years = db.query.taxYears
    .findMany({ columns: { id: true, jahr: true }, where: (row, { eq: equals }) => equals(row.userId, userId) })
    .sync();
  for (const { id, jahr } of years) if (jahr >= von && jahr <= bis) assertTaxYearWritable(db, id, jahr);
}

function assertZeitraumWritable(db: KalenderReader, userId: string, ab: string, bis: string | undefined): void {
  assertJahreWritable(db, userId, Number(ab.slice(0, 4)), bis ? Number(bis.slice(0, 4)) : Number.POSITIVE_INFINITY);
}

function assertStaette(profile: ProfileDraft | null, staetteId: string | undefined) {
  if (staetteId === undefined) return;
  if (!profile?.staetten.some(({ id }) => id === staetteId)) {
    throw new TaxYearError(422, "Die Tätigkeitsstätte gibt es im Profil nicht.", "workplace");
  }
}

export function addRegel(userId: string, input: unknown): GespeicherteRegel {
  const parsed = TagesregelSchema.safeParse(input);
  if (!parsed.success) throw new TaxYearError(422, "Ungültige Angaben für die Regel.");
  return database.transaction((tx) => {
    assertStaette(readProfile(tx, userId).profile, parsed.data.staette_id);
    assertZeitraumWritable(tx, userId, parsed.data.ab, parsed.data.bis);
    const { id } = tx
      .insert(kalenderRegeln)
      .values({ userId, regel: parsed.data })
      .returning({ id: kalenderRegeln.id })
      .get();
    return { ...parsed.data, id };
  });
}

export function endRegel(userId: string, id: string, input: unknown): GespeicherteRegel {
  const parsed = RegelEndeSchema.safeParse(input);
  if (!parsed.success) throw new TaxYearError(422, "Ungültiges Enddatum für die Regel.");
  const { bis } = parsed.data;
  return database.transaction((tx) => {
    const stored = readKalender(tx, userId).regeln.find((regel) => regel.id === id);
    if (!stored) throw new TaxYearError(404, "Die Regel gibt es nicht.");
    if (bis < stored.ab || (stored.bis && bis >= stored.bis)) {
      throw new TaxYearError(422, "Das Ende muss nach dem Start und vor dem bisherigen Ende liegen.");
    }
    // INVARIANT: only the days after the new end change, so only their years must be writable.
    const ersterJahr = Number(bis.slice(0, 4)) + (bis.endsWith("-12-31") ? 1 : 0);
    assertJahreWritable(tx, userId, ersterJahr, stored.bis ? Number(stored.bis.slice(0, 4)) : Number.POSITIVE_INFINITY);
    const { id: _, ...regel } = { ...stored, bis };
    database.$client.run("update kalender_regeln set regel = ? where id = ? and user_id = ?", [
      JSON.stringify(regel),
      id,
      userId,
    ]);
    return { ...regel, id };
  });
}

function parseAusnahme(profile: ProfileDraft | null, input: unknown): Ausnahme {
  const parsed = AusnahmeSchema.safeParse(input);
  if (!parsed.success) throw new TaxYearError(422, "Ungültige Angaben für die Ausnahme.");
  const { staette_id, ab, bis } = parsed.data;
  assertStaette(profile, staette_id);
  const staette = profile?.staetten.find(({ id }) => id === staette_id);
  if (staette && ((staette.von && ab < staette.von) || (staette.bis && bis > staette.bis))) {
    throw new TaxYearError(422, "Die Fahrt liegt außerhalb des Beschäftigungszeitraums der Tätigkeitsstätte.");
  }
  return parsed.data;
}

export function addAusnahme(userId: string, input: unknown): GespeicherteAusnahme {
  return database.transaction((tx) => {
    const ausnahme = parseAusnahme(readProfile(tx, userId).profile, input);
    assertZeitraumWritable(tx, userId, ausnahme.ab, ausnahme.bis);
    const { id } = tx
      .insert(kalenderAusnahmen)
      .values({ userId, ausnahme })
      .returning({ id: kalenderAusnahmen.id })
      .get();
    return { ...ausnahme, id };
  });
}

export function replaceAusnahme(userId: string, id: string, input: unknown): GespeicherteAusnahme {
  return database.transaction((tx) => {
    const ausnahme = parseAusnahme(readProfile(tx, userId).profile, input);
    const stored = readKalender(tx, userId).ausnahmen.find((existing) => existing.id === id);
    if (!stored) throw new TaxYearError(404, "Die Ausnahme gibt es nicht.");
    assertZeitraumWritable(tx, userId, stored.ab, stored.bis);
    assertZeitraumWritable(tx, userId, ausnahme.ab, ausnahme.bis);
    database.$client.run("update kalender_ausnahmen set ausnahme = ? where id = ? and user_id = ?", [
      JSON.stringify(ausnahme),
      id,
      userId,
    ]);
    return { ...ausnahme, id };
  });
}

export function deleteRegel(userId: string, id: string): void {
  database.transaction((tx) => {
    const stored = readKalender(tx, userId).regeln.find((regel) => regel.id === id);
    if (!stored) throw new TaxYearError(404, "Die Regel gibt es nicht.");
    assertZeitraumWritable(tx, userId, stored.ab, stored.bis);
    database.$client.run("delete from kalender_regeln where id = ? and user_id = ?", [id, userId]);
  });
}

export function deleteAusnahme(userId: string, id: string): void {
  database.transaction((tx) => {
    const stored = readKalender(tx, userId).ausnahmen.find((ausnahme) => ausnahme.id === id);
    if (!stored) throw new TaxYearError(404, "Die Ausnahme gibt es nicht.");
    assertZeitraumWritable(tx, userId, stored.ab, stored.bis);
    database.$client.run("delete from kalender_ausnahmen where id = ? and user_id = ?", [id, userId]);
  });
}
