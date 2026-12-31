import { isDeepStrictEqual } from "node:util";
import {
  UNCONFIRMED_ERIC_CODE,
  USER_CONFIRMED_ERIC_CODE,
  USER_NOT_RECEIVED_ERIC_CODE,
  type ResolveTransmissionInput,
} from "@tax-tracker/shared/contracts/certificate";
import { EntrySchema, type Entry } from "@tax-tracker/shared/contracts/entry";
import type { TaxYearAngabenPatch } from "@tax-tracker/shared/contracts/mcp";
import { findFahrtStrecke, type KalenderSumme } from "@tax-tracker/shared/steuer/kalender";
import {
  confirmedNoAfter,
  defaultAngaben,
  YearAngabenSchema,
  type YearAngaben,
} from "@tax-tracker/shared/contracts/tax-year";
import { entries, taxYears } from "@tax-tracker/shared/db/schema";
import {
  arbeitsmittelEffect,
  berechne,
  commuteAmounts,
  eingabenSha256,
  tripFare,
} from "@tax-tracker/shared/steuer/berechne";
import {
  JAHRESWERTE,
  supportedTaxYearSchema,
  type Jahreswerte,
  type SupportedTaxYear,
} from "@tax-tracker/shared/steuer/jahreswerte";
import { database } from "../db";
import { kalenderSummeFuer } from "./kalender";
import { getCompleteProfile, readProfile } from "./profile";

export class TaxYearError extends Error {
  constructor(
    readonly status: 403 | 404 | 409 | 422 | 500 | 502 | 503,
    message: string,
    readonly reason?: "notice" | "profile" | "workplace" | "krypto-ausserhalb-frist",
  ) {
    super(message);
  }
}

export class ConflictError extends TaxYearError {
  constructor(
    message: string,
    readonly affectedYear?: number,
  ) {
    super(409, message);
  }
}

type TaxYear = Omit<typeof taxYears.$inferSelect, "jahr" | "createdAt"> & {
  jahr: SupportedTaxYear;
  createdAt: string;
};
type TaxYearStatus = "entwurf" | "geprueft" | "uebermittelt";

export type YearReader = Pick<typeof database, "query">;
type YearWriter = Pick<typeof database, "query" | "insert">;

export function parseTaxYear(jahr: number): SupportedTaxYear {
  const result = supportedTaxYearSchema.safeParse(jahr);
  if (!result.success) throw new TaxYearError(422, "Wähle ein unterstütztes Steuerjahr.");
  return result.data;
}

function serializeTaxYear(year: typeof taxYears.$inferSelect, jahr: SupportedTaxYear): TaxYear {
  return { ...year, jahr, createdAt: year.createdAt.toISOString() };
}

export function findTaxYear(db: YearReader, userId: string, jahr: number): TaxYear | undefined {
  const supportedYear = parseTaxYear(jahr);
  const year = db.query.taxYears
    .findFirst({
      where: (row, { and, eq }) => and(eq(row.userId, userId), eq(row.jahr, supportedYear)),
    })
    .sync();
  return year && serializeTaxYear(year, supportedYear);
}

export function requireTaxYear(db: YearReader, userId: string, jahr: number): TaxYear {
  const year = findTaxYear(db, userId, jahr);
  if (!year) throw new TaxYearError(404, "Das Steuerjahr wurde noch nicht angelegt.");
  return year;
}

const validEricCodes = [0, 610001003];
const sentCodes = [...validEricCodes, USER_CONFIRMED_ERIC_CODE];
export const UNCONFIRMED_TRANSMISSION_MESSAGE =
  "Der Ausgang der Übermittlung ist unklar. Kläre mit deinem Finanzamt, ob die Erklärung eingegangen ist, und trage das Ergebnis in der Web-App unter „Erklärung“ ein.";

export function isValidEricCode(code: number): boolean {
  return validEricCodes.includes(code);
}

export function wasSent(db: YearReader, yearId: string): boolean {
  const sent = db.query.submissions
    .findFirst({
      columns: { id: true },
      where: (row, { and, eq, inArray }) =>
        and(eq(row.taxYearId, yearId), eq(row.mode, "sende"), inArray(row.ericCode, sentCodes)),
    })
    .sync();
  return sent !== undefined;
}

export function previousYearContext(db: YearReader, userId: string, jahr: number, angaben: YearAngaben) {
  const prior = supportedTaxYearSchema.safeParse(jahr - 1);
  const previous = prior.success ? findTaxYear(db, userId, prior.data) : undefined;
  const sparzulageHinweis =
    angaben.antraege.spar_zulage === undefined && previous?.angaben.antraege.spar_zulage && wasSent(db, previous.id)
      ? `Hattest du ${jahr} wieder vermögenswirksame Leistungen?`
      : undefined;
  return { previous: previous?.angaben, sparzulageHinweis };
}

function readArbeitsmittel(db: YearReader, owner: { userId: string } | { yearId: string }) {
  return db.query.entries
    .findMany({
      extras: (row, { sql }) => ({
        jahr: sql<number>`(select jahr from tax_years where id = ${row.taxYearId})`.as("jahr"),
      }),
      where: (row, { and, eq, inArray, sql }) =>
        and(
          eq(row.kind, "n.arbeitsmittel"),
          "yearId" in owner
            ? eq(row.taxYearId, owner.yearId)
            : inArray(row.taxYearId, sql`(select id from tax_years where user_id = ${owner.userId})`),
        ),
    })
    .sync()
    .map(({ jahr, ...row }) => ({ ...serializeEntry(row), jahr }))
    .filter((entry) => entry.kind === "n.arbeitsmittel");
}

// INVARIANT: one API process owns the SQLite database and its in-flight transmissions.
export const submittingTaxYears = new Set<string>();

function assertNotSubmitting(yearId: string): void {
  if (submittingTaxYears.has(yearId)) {
    throw new ConflictError("Für dieses Steuerjahr läuft bereits eine Übermittlung.");
  }
}

export function assertTaxYearWritable(db: YearReader, yearId: string, affectedYear?: number): void {
  assertNotSubmitting(yearId);
  if (wasSent(db, yearId)) {
    throw new ConflictError("Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt.");
  }
  const unconfirmed = db.query.submissions
    .findFirst({
      columns: { id: true },
      where: (row, { and, eq }) =>
        and(eq(row.taxYearId, yearId), eq(row.mode, "sende"), eq(row.ericCode, UNCONFIRMED_ERIC_CODE)),
    })
    .sync();
  if (unconfirmed) throw new ConflictError(UNCONFIRMED_TRANSMISSION_MESSAGE, affectedYear);
}

export function assertArbeitsmittelYearsWritable(
  db: YearReader,
  year: TaxYear,
  before: readonly Entry[],
  after: readonly Entry[] = [],
): void {
  const previous = before.filter((entry) => entry.kind === "n.arbeitsmittel");
  const next = after.filter((entry) => entry.kind === "n.arbeitsmittel");
  if (!previous.length && !next.length) return;
  const otherYears = db.query.taxYears
    .findMany({
      columns: { id: true, jahr: true },
      where: (row, { and, eq, ne }) => and(eq(row.userId, year.userId), ne(row.id, year.id)),
    })
    .sync();
  for (const other of otherYears) {
    const jahr = parseTaxYear(other.jahr);
    const oldEffects = previous.map((entry) => arbeitsmittelEffect(jahr, entry)).filter(Boolean);
    const newEffects = next.map((entry) => arbeitsmittelEffect(jahr, entry)).filter(Boolean);
    if (!isDeepStrictEqual(oldEffects, newEffects)) assertTaxYearWritable(db, other.id, jahr);
  }
}

export function insertTaxYear(db: YearWriter, userId: string, jahr: number, angaben = defaultAngaben): TaxYear {
  const supportedYear = parseTaxYear(jahr);
  const year = db.insert(taxYears).values({ userId, jahr: supportedYear, angaben }).returning().get();
  return serializeTaxYear(year, supportedYear);
}

export function ensureTaxYear(userId: string, jahr: number): TaxYear {
  return database.transaction((tx) => findTaxYear(tx, userId, jahr) ?? insertTaxYear(tx, userId, jahr), {
    behavior: "immediate",
  });
}

export function upsertTaxYear(userId: string, jahr: number, angaben: YearAngaben): TaxYear {
  if (jahr < 2026 && angaben.krypto_ausserhalb_frist_cent !== undefined)
    throw new TaxYearError(422, "Verkaufspreise außerhalb der Jahresfrist sind erst ab 2026 vorgesehen.");
  return database.transaction(
    (tx) => {
      const year = findTaxYear(tx, userId, jahr);
      if (!year) return insertTaxYear(tx, userId, jahr, angaben);
      assertTaxYearWritable(tx, year.id);
      database.$client.run("update tax_years set angaben = ? where id = ?", [JSON.stringify(angaben), year.id]);
      return { ...year, angaben };
    },
    { behavior: "immediate" },
  );
}

export function patchTaxYearAngaben(userId: string, jahr: number, patch: TaxYearAngabenPatch): TaxYear {
  return database.transaction(
    (tx) => {
      const existing = findTaxYear(tx, userId, jahr);
      if (existing) assertTaxYearWritable(tx, existing.id);
      const current = existing?.angaben ?? defaultAngaben;
      const sparerPbNicht =
        patch.kap && "sparer_pb_nicht_erklaert_cent" in patch.kap
          ? (patch.kap.sparer_pb_nicht_erklaert_cent ?? undefined)
          : current.kap.sparer_pb_nicht_erklaert_cent;
      if (patch.kap?.guenstiger && sparerPbNicht && patch.kap.sparer_pb_nicht_erklaert_cent === undefined)
        throw new TaxYearError(
          422,
          "Gib für die Günstigerprüfung alle Kapitalerträge an. Prüfe den Sparer-Pauschbetrag in den Jahresangaben.",
        );
      const { elstam_freibetrag = current.elstam_freibetrag } = patch;
      const { vortrag_festgestellt = current.verlust.vortrag_festgestellt } = patch.verlust ?? {};
      const merged: YearAngaben = {
        ...current,
        beruf: patch.beruf ?? current.beruf,
        elstam_freibetrag: elstam_freibetrag ?? false,
        confirmedNo: confirmedNoAfter(current, {
          elstam_freibetrag: patch.elstam_freibetrag,
          "verlust.vortrag_festgestellt": patch.verlust?.vortrag_festgestellt,
        }),
        belege_nachgereicht: patch.belege_nachgereicht ?? current.belege_nachgereicht,
        antraege: { ...current.antraege, ...patch.antraege },
        kap: {
          guenstiger: patch.kap?.guenstiger ?? current.kap.guenstiger,
          ueberpruefung: patch.kap?.ueberpruefung ?? current.kap.ueberpruefung,
          ...(sparerPbNicht !== undefined ? { sparer_pb_nicht_erklaert_cent: sparerPbNicht } : {}),
        },
        verlust: { ...current.verlust, ...patch.verlust, vortrag_festgestellt: vortrag_festgestellt ?? false },
      };
      const parsed = YearAngabenSchema.safeParse(merged);
      if (!parsed.success) throw new TaxYearError(422, "Ungültige Jahresangaben.");
      if (!existing) return insertTaxYear(tx, userId, jahr, parsed.data);
      database.$client.run("update tax_years set angaben = ? where id = ?", [JSON.stringify(parsed.data), existing.id]);
      return { ...existing, angaben: parsed.data };
    },
    { behavior: "immediate" },
  );
}

export function deleteTaxYear(userId: string, jahr: number): void {
  database.transaction(
    (tx) => {
      const year = requireTaxYear(tx, userId, jahr);
      assertTaxYearWritable(tx, year.id);
      const sent = tx.query.submissions
        .findFirst({
          columns: { id: true },
          where: (row, { and, eq }) => and(eq(row.taxYearId, year.id), eq(row.mode, "sende")),
        })
        .sync();
      if (sent) throw new ConflictError("Für dieses Steuerjahr liegt bereits eine Übermittlung vor.");
      assertArbeitsmittelYearsWritable(tx, year, readArbeitsmittel(tx, { yearId: year.id }));
      database.$client.run("delete from submissions where tax_year_id = ? and mode != 'sende'", [year.id]);
      database.$client.run("delete from tax_years where id = ?", [year.id]);
    },
    { behavior: "immediate" },
  );
}

export function resolveUnconfirmedTransmission(
  userId: string,
  jahr: SupportedTaxYear,
  { submissionId, received }: ResolveTransmissionInput,
): void {
  database.transaction(
    (tx) => {
      const year = requireTaxYear(tx, userId, jahr);
      assertNotSubmitting(year.id);
      // INVARIANT: match the exact attempt, so an outdated tab cannot release a later one and cause a second filing.
      const { changes } = database.$client.run(
        "update submissions set eric_code = ? where id = ? and tax_year_id = ? and mode = 'sende' and eric_code = ?",
        [
          received ? USER_CONFIRMED_ERIC_CODE : USER_NOT_RECEIVED_ERIC_CODE,
          submissionId,
          year.id,
          UNCONFIRMED_ERIC_CODE,
        ],
      );
      if (!changes) throw new ConflictError("Diese Übermittlung ist bereits geklärt. Lade die Seite neu.");
    },
    { behavior: "immediate" },
  );
}

export function serializeEntry(row: typeof entries.$inferSelect) {
  const { id, taxYearId, createdAt, updatedAt, datum, documentId, idempotencyKey, edatenId: _, ...content } = row;
  const entry = EntrySchema.parse({
    ...content,
    datum: datum ?? undefined,
    documentId: documentId ?? undefined,
    idempotencyKey: idempotencyKey ?? undefined,
  });
  return { ...entry, id, taxYearId, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

export function entryAmountCent(entry: Entry, rates: Jahreswerte, kalender: KalenderSumme): number | null {
  switch (entry.kind) {
    case "lstb":
      return entry.payload.brutto_cent;
    case "offen":
      return entry.payload.betrag_cent ?? null;
    case "n.wege": {
      const tage = findFahrtStrecke(kalender, entry.payload.staette_id, entry.payload.wohnort_id)?.tage ?? 0;
      const { car, other } = commuteAmounts({ ...entry.payload, tage }, rates);
      return Math.max(car + Math.min(other, rates.entfernung_hoechstbetrag_cent), entry.payload.oepnv_kosten_cent ?? 0);
    }
    case "n.homeoffice":
      return Math.min(kalender.homeofficeTage, rates.homeoffice_max_tage) * rates.homeoffice_tag_cent;
    case "n.arbeitsmittel":
    case "n.berufsverband":
    case "n.sonstige":
    case "sa.spende":
    case "vor.versicherung":
    case "est1a.lohnersatz":
      return entry.payload.betrag_cent;
    case "sa.kirchensteuer":
      return entry.payload.richtung === "erstattet" ? -entry.payload.betrag_cent : entry.payload.betrag_cent;
    case "vor.kv_meldung":
      return (
        entry.payload.kv_basis_cent +
        entry.payload.pv_cent +
        (entry.payload.wahl_cent ?? 0) -
        (entry.payload.erstattet_cent ?? 0) -
        (entry.payload.zuschuss_cent ?? 0)
      );
    case "n.fortbildung":
      return Math.max(0, entry.payload.betrag_cent - (entry.payload.zuschuss_cent ?? 0));
    case "n.reise": {
      const trip = entry.payload;
      const fare = tripFare(trip).cent;
      return Math.max(
        0,
        fare + (trip.uebernachtung_cent ?? 0) + (trip.reisenebenkosten_cent ?? 0) - (trip.erstattung_cent ?? 0),
      );
    }
    case "n.verpflegung": {
      const meal = entry.payload;
      return Math.max(
        0,
        (meal.tage_8h + meal.tage_anab) * rates.verpflegung_8h_cent +
          meal.tage_24h * rates.verpflegung_24h_cent -
          (meal.kuerzung_cent ?? 0) -
          (meal.erstattung_cent ?? 0),
      );
    }
    case "kap.bescheinigung": {
      const kap = entry.payload;
      return kap.ertraege_cent - kap.verlustbescheinigung_aktien_cent - kap.verlustbescheinigung_sonst_cent;
    }
    case "kap.ohne_abzug": {
      const kap = entry.payload;
      return kap.ertraege_cent - (kap.verlust_aktien_cent ?? 0) - (kap.verlust_sonst_cent ?? 0);
    }
    case "so.veraeusserung": {
      const sale = entry.payload;
      return sale.erloes_cent - sale.anschaffung_cent - sale.wk_cent;
    }
    case "so.leistung":
      return entry.payload.betrag_cent - (entry.payload.wk_cent ?? 0);
  }
}

type YearKey = { userId: string; jahr: SupportedTaxYear; id?: string };

export function readYearEntries(db: YearReader, { userId, jahr, id }: YearKey, kind?: Entry["kind"]) {
  const snapshot = readProfile(db, userId, id);
  const kalender = kalenderSummeFuer(db, userId, jahr, snapshot);
  if (id === undefined) return { snapshot, kalender, entries: [] };
  const rates = JAHRESWERTE[jahr];
  const entries = db.query.entries
    .findMany({
      where: (row, { and, eq }) => and(eq(row.taxYearId, id), kind === undefined ? undefined : eq(row.kind, kind)),
      orderBy: (row, { desc }) => [desc(row.datum), desc(row.createdAt), desc(row.id)],
    })
    .sync()
    .map((row) => {
      const entry = serializeEntry(row);
      return { ...entry, amountCent: entryAmountCent(entry, rates, kalender) };
    });
  return { snapshot, kalender, entries };
}

export function yearSummary(
  yearEntries: readonly Pick<Entry, "kind">[],
  { lohn, werbungskostenCent, kap, so, sa, vor, lohnersatzCent, veranlagung }: ReturnType<typeof berechne>["vorschau"],
) {
  const count = (match: (kind: Entry["kind"]) => boolean) => yearEntries.filter(({ kind }) => match(kind)).length;
  return {
    entryCount: yearEntries.length,
    lstbCount: count((kind) => kind === "lstb"),
    offenCount: count((kind) => kind === "offen"),
    bruttoCent: lohn.bruttoCent,
    werbungskostenCount: count((kind) => kind.startsWith("n.")),
    werbungskostenCent,
    kap,
    so,
    sa,
    vor,
    lohnersatzCent,
    veranlagung,
  };
}

export function loadYear(
  db: YearReader,
  userId: string,
  jahr: SupportedTaxYear,
  year = findTaxYear(db, userId, jahr),
  equipment = readArbeitsmittel(db, { userId }),
) {
  const { snapshot, kalender, entries } = readYearEntries(db, year ?? { userId, jahr });
  const profile = getCompleteProfile(snapshot);
  const angaben = year?.angaben ?? defaultAngaben;
  const result = berechne(jahr, profile, { angaben }, entries, equipment, kalender);
  const history = year
    ? db.query.submissions
        .findMany({
          where: (row, { eq }) => eq(row.taxYearId, year.id),
          orderBy: (row, { desc }) => [desc(row.createdAt), desc(row.id)],
        })
        .sync()
    : [];
  const transmission = history.find(({ mode, ericCode }) => mode === "sende" && sentCodes.includes(ericCode));
  const validations = history.filter(({ mode }) => mode === "validiere");
  const latestValid = validations.find(
    ({ ericCode, meldungen }) =>
      isValidEricCode(ericCode) &&
      Array.isArray(meldungen) &&
      meldungen.every(
        (meldung: unknown) =>
          typeof meldung === "object" && meldung !== null && "art" in meldung && meldung.art === "hinweis",
      ),
  );
  let cachedHash: string | undefined;
  const hash = () => (cachedHash ??= eingabenSha256(jahr, profile, angaben, entries, equipment, kalender));
  const checked = profile && !result.fehler.length && latestValid && latestValid.eingabenSha256 === hash();
  const status: TaxYearStatus = transmission ? "uebermittelt" : checked ? "geprueft" : "entwurf";
  const latest = validations[0];
  return { year, entries, equipment, result, hash, status, history, latest, transmission };
}

function yearDetails(db: YearReader, year: TaxYear, equipment?: ReturnType<typeof readArbeitsmittel>) {
  const { entries, status, result } = loadYear(db, year.userId, year.jahr, year, equipment);
  return { ...year, status, entries, summary: yearSummary(entries, result.vorschau) };
}

export async function getTaxYear(userId: string, jahr: number) {
  return database.transaction((tx) => yearDetails(tx, requireTaxYear(tx, userId, jahr)));
}

export async function listTaxYears(userId: string) {
  return database.transaction((tx) => {
    const equipment = readArbeitsmittel(tx, { userId });
    return tx.query.taxYears
      .findMany({
        where: (row, { eq }) => eq(row.userId, userId),
        orderBy: (row, { desc }) => [desc(row.jahr)],
      })
      .sync()
      .map((row) => {
        const year = serializeTaxYear(row, supportedTaxYearSchema.parse(row.jahr));
        const { entries: _entries, ...details } = yearDetails(tx, year, equipment);
        return details;
      });
  });
}
