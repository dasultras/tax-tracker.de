import { EntrySchema, type Entry } from "@tax-tracker/shared/contracts/entry";
import { YearAngabenSchema, type YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { entries, taxYears } from "@tax-tracker/shared/db/schema";
import {
  JAHRESWERTE,
  supportedTaxYearSchema,
  type Jahreswerte,
  type SupportedTaxYear,
} from "@tax-tracker/shared/steuer/jahreswerte";
import { database } from "../db";

export class TaxYearError extends Error {
  constructor(
    readonly status: 403 | 404 | 409 | 422,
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
type TaxYearStatus = "entwurf" | "geprueft" | "uebermittelt";

const defaultAngaben: YearAngaben = {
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

function parseTaxYear(jahr: number): SupportedTaxYear {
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

function yearStatus(db: YearReader, yearId: string): TaxYearStatus {
  const sent = db.query.submissions
    .findFirst({
      columns: { id: true },
      where: (row, { and, eq, inArray }) =>
        and(eq(row.taxYearId, yearId), eq(row.mode, "sende"), inArray(row.ericCode, [0, 610001007])),
    })
    .sync();
  return sent ? "uebermittelt" : "entwurf";
}

export function assertTaxYearWritable(db: YearReader, yearId: string): void {
  if (yearStatus(db, yearId) === "uebermittelt") {
    throw new ConflictError("Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt.");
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

export function deleteTaxYear(userId: string, jahr: number): void {
  database.transaction(
    (tx) => {
      const year = requireTaxYear(tx, userId, jahr);
      assertTaxYearWritable(tx, year.id);
      const submission = tx.query.submissions
        .findFirst({
          columns: { id: true },
          where: (row, { eq }) => eq(row.taxYearId, year.id),
        })
        .sync();
      if (submission)
        throw new ConflictError("Für dieses Steuerjahr liegen bereits Prüfungen oder Übermittlungen vor.");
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

function commuteAmounts({ tage, km, km_pkw }: Extract<Entry, { kind: "n.wege" }>["payload"], rates: Jahreswerte) {
  const distanceAmount = (distance: number) =>
    Math.min(distance, 20) * rates.entfernung_bis_20_km_cent +
    Math.max(0, distance - 20) * rates.entfernung_ab_21_km_cent;
  const car = tage * distanceAmount(km_pkw);
  return { car, other: tage * distanceAmount(km) - car };
}

function entryAmountCent(entry: Entry, rates: Jahreswerte): number | null {
  switch (entry.kind) {
    case "lstb":
      return entry.payload.brutto_cent;
    case "offen":
      return entry.payload.betrag_cent ?? null;
    case "n.wege": {
      const { car, other } = commuteAmounts(entry.payload, rates);
      return Math.max(car + Math.min(other, rates.entfernung_hoechstbetrag_cent), entry.payload.oepnv_kosten_cent ?? 0);
    }
    case "n.homeoffice":
      return Math.min(entry.payload.tage, rates.homeoffice_max_tage) * rates.homeoffice_tag_cent;
    case "n.arbeitsmittel":
    case "n.berufsverband":
    case "n.sonstige":
      return entry.payload.betrag_cent;
    case "n.fortbildung":
      return Math.max(0, entry.payload.betrag_cent - (entry.payload.zuschuss_cent ?? 0));
    case "n.reise": {
      const trip = entry.payload;
      const fare =
        "fahrtkosten_cent" in trip
          ? trip.fahrtkosten_cent
          : trip.firmenwagen
            ? 0
            : trip.km_gefahren * (trip.fahrzeug === "pkw" ? 30 : 20);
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
  }
}

export function readYearEntries(db: YearReader, year: TaxYear, kind?: Entry["kind"]) {
  const rates = JAHRESWERTE[year.jahr];
  return db.query.entries
    .findMany({
      where: (row, { and, eq }) => and(eq(row.taxYearId, year.id), kind === undefined ? undefined : eq(row.kind, kind)),
      orderBy: (row, { desc }) => [desc(row.datum), desc(row.createdAt), desc(row.id)],
    })
    .sync()
    .map((row) => {
      const entry = serializeEntry(row);
      return { ...entry, amountCent: entryAmountCent(entry, rates) };
    });
}

function summarize(jahr: SupportedTaxYear, yearEntries: ReturnType<typeof readYearEntries>) {
  const rates = JAHRESWERTE[jahr];
  const summary = {
    entryCount: yearEntries.length,
    lstbCount: 0,
    bruttoCent: 0,
    werbungskostenCount: 0,
    werbungskostenCent: 0,
    offenCount: 0,
  };
  let homeofficeDays = 0;
  let commuteCar = 0;
  let commuteOther = 0;
  let transitCosts = 0;
  let commuteReimbursements = 0;

  for (const entry of yearEntries) {
    if (entry.kind === "lstb") {
      summary.lstbCount++;
      summary.bruttoCent += entry.payload.brutto_cent;
      commuteReimbursements += (entry.payload.ag_fahrt_stfrei_cent ?? 0) + (entry.payload.ag_fahrt_pausch_cent ?? 0);
      continue;
    }
    if (entry.kind === "offen") {
      summary.offenCount++;
      continue;
    }

    summary.werbungskostenCount++;
    if (entry.kind === "n.wege") {
      const { car, other } = commuteAmounts(entry.payload, rates);
      commuteCar += car;
      commuteOther += other;
      transitCosts += entry.payload.oepnv_kosten_cent ?? 0;
    } else if (entry.kind === "n.homeoffice") {
      homeofficeDays += entry.payload.tage;
    } else {
      summary.werbungskostenCent += entry.amountCent ?? 0;
    }
  }

  summary.werbungskostenCent +=
    Math.min(homeofficeDays, rates.homeoffice_max_tage) * rates.homeoffice_tag_cent +
    Math.max(
      0,
      Math.max(commuteCar + Math.min(commuteOther, rates.entfernung_hoechstbetrag_cent), transitCosts) -
        commuteReimbursements,
    );
  return summary;
}

export function getTaxYear(userId: string, jahr: number) {
  return database.transaction((tx) => {
    const year = requireTaxYear(tx, userId, jahr);
    const yearEntries = readYearEntries(tx, year);
    return {
      ...year,
      status: yearStatus(tx, year.id),
      entries: yearEntries,
      summary: summarize(year.jahr, yearEntries),
    };
  });
}

export function listTaxYears(userId: string) {
  return database.transaction((tx) =>
    tx.query.taxYears
      .findMany({
        where: (row, { eq }) => eq(row.userId, userId),
        orderBy: (row, { desc }) => [desc(row.jahr)],
      })
      .sync()
      .map((year) => {
        const saved = serializeTaxYear(year, supportedTaxYearSchema.parse(year.jahr));
        return {
          ...saved,
          status: yearStatus(tx, saved.id),
          summary: summarize(saved.jahr, readYearEntries(tx, saved)),
        };
      }),
  );
}
