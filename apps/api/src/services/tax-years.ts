import { isDeepStrictEqual } from "node:util";
import { EntrySchema, type Entry } from "@tax-tracker/shared/contracts/entry";
import { findFahrtStrecke, type KalenderSumme } from "@tax-tracker/shared/steuer/kalender";
import { YearAngabenSchema, type YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { entries, submissions, taxYears } from "@tax-tracker/shared/db/schema";
import {
  arbeitsmittelEffect,
  berechne,
  commuteAmounts,
  eingabenSha256,
  tripFare,
  type TaxEntry,
} from "@tax-tracker/shared/steuer/berechne";
import {
  JAHRESWERTE,
  supportedTaxYearSchema,
  type Jahreswerte,
  type SupportedTaxYear,
} from "@tax-tracker/shared/steuer/jahreswerte";
import { database } from "../db";
import { kalenderSummeFuer } from "./kalender";
import { getCompleteProfile, type ProfileSnapshot, readProfile } from "./profile";

export class TaxYearError extends Error {
  constructor(
    readonly status: 403 | 404 | 409 | 422 | 500 | 502 | 503,
    message: string,
  ) {
    super(message);
  }
}

export class ConflictError extends TaxYearError {
  constructor(message: string) {
    super(409, message);
  }
}

type TaxYear = Omit<typeof taxYears.$inferSelect, "jahr" | "createdAt"> & {
  jahr: SupportedTaxYear;
  createdAt: string;
};
type Submission = typeof submissions.$inferSelect;
type TaxYearStatus = "entwurf" | "geprueft" | "uebermittelt";

export const defaultAngaben: YearAngaben = {
  beruf: "Nicht angegeben",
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

type YearReader = Pick<typeof database, "query">;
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
// INVARIANT: native ERiC codes are non-negative.
export const UNCONFIRMED_ERIC_CODE = -1;
export const UNCONFIRMED_TRANSMISSION_MESSAGE =
  "Der Ausgang der Übermittlung ist unklar. Kläre mit deinem Finanzamt, ob die Erklärung eingegangen ist.";

export function isValidEricCode(code: number): boolean {
  return validEricCodes.includes(code);
}

export function wasSent(db: YearReader, yearId: string): boolean {
  const sent = db.query.submissions
    .findFirst({
      columns: { id: true },
      where: (row, { and, eq, inArray }) =>
        and(eq(row.taxYearId, yearId), eq(row.mode, "sende"), inArray(row.ericCode, validEricCodes)),
    })
    .sync();
  return sent !== undefined;
}

export function validationSubmissions(db: YearReader, yearId: string) {
  return db.query.submissions
    .findMany({
      where: (row, { and, eq }) => and(eq(row.taxYearId, yearId), eq(row.mode, "validiere")),
      orderBy: (row, { desc }) => [desc(row.createdAt), desc(row.id)],
    })
    .sync();
}

export function yearStatus(
  db: YearReader,
  yearId: string,
  validations: Submission[],
  currentHash: string | null,
): TaxYearStatus {
  if (wasSent(db, yearId)) return "uebermittelt";
  const latestValid = validations.find(
    ({ ericCode, meldungen }) =>
      isValidEricCode(ericCode) &&
      Array.isArray(meldungen) &&
      meldungen.every(
        (meldung: unknown) =>
          typeof meldung === "object" && meldung !== null && "art" in meldung && meldung.art === "hinweis",
      ),
  );
  return latestValid && latestValid.eingabenSha256 === currentHash ? "geprueft" : "entwurf";
}

function arbeitsmittelForYear(db: YearReader, yearId: string) {
  return db.query.entries
    .findMany({
      where: (row, { and, eq }) => and(eq(row.taxYearId, yearId), eq(row.kind, "n.arbeitsmittel")),
    })
    .sync()
    .map(serializeEntry)
    .filter((entry) => entry.kind === "n.arbeitsmittel");
}

export function allArbeitsmittel(db: YearReader, userId: string) {
  return db.query.taxYears
    .findMany({
      where: (row, { eq }) => eq(row.userId, userId),
      columns: { id: true },
    })
    .sync()
    .flatMap(({ id }) => arbeitsmittelForYear(db, id));
}

// INVARIANT: one API process owns the SQLite database and its in-flight transmissions.
export const submittingTaxYears = new Set<string>();

export function assertTaxYearWritable(db: YearReader, yearId: string): void {
  if (submittingTaxYears.has(yearId)) {
    throw new ConflictError("Für dieses Steuerjahr läuft bereits eine Übermittlung.");
  }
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
  if (unconfirmed) throw new ConflictError(UNCONFIRMED_TRANSMISSION_MESSAGE);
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
    if (!isDeepStrictEqual(oldEffects, newEffects)) assertTaxYearWritable(db, other.id);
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

export function upsertTaxYear(userId: string, jahr: number, input: unknown): TaxYear {
  const parsed = YearAngabenSchema.safeParse(input);
  if (!parsed.success) throw new TaxYearError(422, "Ungültige Jahresangaben.");
  const angaben = parsed.data;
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

export type TaxYearAngabenPatch = {
  beruf?: string;
  antraege?: Partial<YearAngaben["antraege"]>;
  elstam_freibetrag?: boolean;
  belege_nachgereicht?: boolean;
  kap?: {
    guenstiger?: boolean;
    ueberpruefung?: boolean;
    sparer_pb_nicht_erklaert_cent?: number | null;
  };
  verlust?: Partial<YearAngaben["verlust"]>;
};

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
      const merged: YearAngaben = {
        ...current,
        ...(patch.beruf !== undefined ? { beruf: patch.beruf } : {}),
        ...(patch.elstam_freibetrag !== undefined ? { elstam_freibetrag: patch.elstam_freibetrag } : {}),
        ...(patch.belege_nachgereicht !== undefined ? { belege_nachgereicht: patch.belege_nachgereicht } : {}),
        antraege: { ...current.antraege, ...patch.antraege },
        kap: {
          guenstiger: patch.kap?.guenstiger ?? current.kap.guenstiger,
          ueberpruefung: patch.kap?.ueberpruefung ?? current.kap.ueberpruefung,
          ...(sparerPbNicht !== undefined ? { sparer_pb_nicht_erklaert_cent: sparerPbNicht } : {}),
        },
        verlust: { ...current.verlust, ...patch.verlust },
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
      assertArbeitsmittelYearsWritable(tx, year, arbeitsmittelForYear(tx, year.id));
      database.$client.run("delete from submissions where tax_year_id = ? and mode != 'sende'", [year.id]);
      database.$client.run("delete from tax_years where id = ?", [year.id]);
    },
    { behavior: "immediate" },
  );
}

export function serializeEntry(row: typeof entries.$inferSelect) {
  const { id, taxYearId, createdAt, updatedAt, datum, documentId, idempotencyKey, ...content } = row;
  const entry = EntrySchema.parse({
    ...content,
    datum: datum ?? undefined,
    documentId: documentId ?? undefined,
    idempotencyKey: idempotencyKey ?? undefined,
  });
  return { ...entry, id, taxYearId, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

function entryAmountCent(entry: Entry, rates: Jahreswerte, kalender: KalenderSumme): number | null {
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

export function readYearEntries(db: YearReader, year: TaxYear, kalender: KalenderSumme, kind?: Entry["kind"]) {
  const rates = JAHRESWERTE[year.jahr];
  return db.query.entries
    .findMany({
      where: (row, { and, eq }) => and(eq(row.taxYearId, year.id), kind === undefined ? undefined : eq(row.kind, kind)),
      orderBy: (row, { desc }) => [desc(row.datum), desc(row.createdAt), desc(row.id)],
    })
    .sync()
    .map((row) => {
      const entry = serializeEntry(row);
      if (entry.kind === "n.wege" && kalender.legacyWohnortId) entry.payload.wohnort_id ??= kalender.legacyWohnortId;
      return { ...entry, amountCent: entryAmountCent(entry, rates, kalender) };
    });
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

function yearDetails(
  db: YearReader,
  year: TaxYear,
  snapshot: ProfileSnapshot,
  equipment: TaxEntry<"n.arbeitsmittel">[],
) {
  const profile = getCompleteProfile(snapshot);
  const kalender = kalenderSummeFuer(db, year.userId, year.jahr, snapshot);
  const yearEntries = readYearEntries(db, year, kalender);
  const { vorschau, fehler } = berechne(year.jahr, profile, year, yearEntries, equipment, kalender);
  const validations = validationSubmissions(db, year.id);
  const currentHash =
    profile && validations.length && !fehler.length
      ? eingabenSha256(year.jahr, profile, year.angaben, yearEntries, equipment, kalender)
      : null;
  return {
    ...year,
    status: yearStatus(db, year.id, validations, currentHash),
    entries: yearEntries,
    summary: yearSummary(yearEntries, vorschau),
  };
}

export async function getTaxYear(userId: string, jahr: number) {
  return database.transaction((tx) =>
    yearDetails(tx, requireTaxYear(tx, userId, jahr), readProfile(tx, userId), allArbeitsmittel(tx, userId)),
  );
}

export async function listTaxYears(userId: string) {
  return database.transaction((tx) => {
    const snapshot = readProfile(tx, userId);
    const equipment = allArbeitsmittel(tx, userId);
    return tx.query.taxYears
      .findMany({
        where: (row, { eq }) => eq(row.userId, userId),
        orderBy: (row, { desc }) => [desc(row.jahr)],
      })
      .sync()
      .map((year) => {
        const { entries: _entries, ...details } = yearDetails(
          tx,
          serializeTaxYear(year, supportedTaxYearSchema.parse(year.jahr)),
          snapshot,
          equipment,
        );
        return details;
      });
  });
}
