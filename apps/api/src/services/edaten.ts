import type { EdatenImport, EdatenZugang } from "@tax-tracker/shared/contracts/edaten";
import type { BelegFehler } from "@tax-tracker/shared/contracts/eric";
import { entries } from "@tax-tracker/shared/db/schema";
import {
  belegTitel,
  differingKeys,
  mapBeleg,
  sameEmployer,
  type Beleg,
  type BelegEntry,
} from "@tax-tracker/shared/steuer/edaten";
import { JAHRESWERTE, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { kalenderSumme } from "@tax-tracker/shared/steuer/kalender";
import { database } from "../db";
import { logEvent } from "../logger";
import { usableCertificate } from "./certificates";
import { nextUpdatedAt, parseEntry, requireEntry } from "./entries";
import { requireEricNotice } from "./eric-notice";
import { activateBelege, fetchBelege } from "./eric";
import { readProfile } from "./profile";
import { requireHerstellerId } from "./tax-validation";
import {
  assertTaxYearWritable,
  ConflictError,
  entryAmountCent,
  findTaxYear,
  insertTaxYear,
  readYearEntries,
  TaxYearError,
} from "./tax-years";

// UPSTREAM: VaSt_Fehlercodes.ods pairs old (0800…) and new (3710…) numbers, the retrieval server still answers with the old ones
const NICHT_FREIGESCHALTET = new Set(["080070316", "371015220"]);
const BEREITS_FREIGESCHALTET = new Set(["080070320", "371015223", "080070322", "371015224"]);
const ANDERE_PERSON = "Das Zertifikat passt nicht zur Steuer-ID in deinem Profil.";
const ABLEHNUNGEN: Record<string, string> = {
  "081005221": "Mit einem Testzertifikat gibt ELSTER hier keine Bescheinigungen heraus.",
  "081005223":
    "Dein ELSTER-Konto ist nicht auf deine Steuer-ID registriert. Für den Abruf brauchst du ein persönliches Konto mit Steuer-ID bei Mein ELSTER.",
  "080070313": ANDERE_PERSON,
  "371015218": ANDERE_PERSON,
};

type Existing = Extract<ReturnType<typeof readYearEntries>["entries"][number], BelegEntry>;

const toEntry = (titel: string, entry: EdatenImport["belege"][number]["entry"]) =>
  parseEntry({ ...entry, titel, herkunft: "edaten", via: "web" });

function zugangsdaten(userId: string, { certificateId, pin }: EdatenZugang) {
  requireEricNotice(userId);
  const herstellerId = requireHerstellerId();
  const { test, pfxEnc } = usableCertificate(userId, certificateId);
  return { herstellerId, test, pfxEncBase64: Buffer.from(pfxEnc).toString("base64"), pin, userId };
}

function rejection({ code, returncodes: [returncode] }: BelegFehler): TaxYearError {
  logEvent("error", "edaten_failed", { code: returncode ? `${code}/${returncode}` : String(code) });
  const known = returncode && ABLEHNUNGEN[returncode];
  if (known) return new TaxYearError(422, known);
  const reference = returncode ? `Rückgabecode ${returncode}` : `ERiC-Code ${code}`;
  return new TaxYearError(502, `ELSTER hat die Anfrage abgelehnt (${reference}). Versuch es später erneut.`);
}

export async function activateEdaten(userId: string, zugang: EdatenZugang): Promise<void> {
  const result = await activateBelege(zugangsdaten(userId, zugang));
  if (result.status === "fehler" && !result.returncodes.some((code) => BEREITS_FREIGESCHALTET.has(code)))
    throw rejection(result);
}

function readBeleg(belegart: string, xml: string | null, idnr: string, jahr: SupportedTaxYear) {
  const unreadable = (grund: string): Extract<Beleg, { entry: null }> => {
    logEvent("error", "edaten_unreadable");
    return { titel: belegTitel(belegart), entry: null, grund, nichtUebernommen: [] };
  };
  if (xml === null)
    return unreadable("Der Inhalt fehlt oder ist beschädigt. Versuch es später erneut oder trag die Werte selbst ein.");
  try {
    const beleg = mapBeleg(xml, idnr, jahr);
    if (!beleg.entry) return beleg;
    return { ...beleg, parsed: toEntry(beleg.titel, beleg.entry) };
  } catch {
    return unreadable("Die App kann diese Bescheinigung nicht lesen. Trag die Werte selbst ein.");
  }
}

export async function previewEdaten(userId: string, jahr: SupportedTaxYear, zugang: EdatenZugang) {
  const credentials = zugangsdaten(userId, zugang);
  const idnr = readProfile(database, userId).profile?.person.idnr;
  if (!idnr) throw new TaxYearError(422, "Trag zuerst deine Steuer-ID im Profil ein.");
  const year = findTaxYear(database, userId, jahr);
  if (year) assertTaxYearWritable(database, year.id);

  const result = await fetchBelege({ ...credentials, idnr, jahr });
  if (result.status === "fehler") {
    if (result.returncodes.some((code) => NICHT_FREIGESCHALTET.has(code)))
      return { status: "nicht_freigeschaltet" as const };
    throw rejection(result);
  }

  const { existing, edatenIds, sparzulage } = database.transaction((tx) => {
    const current = findTaxYear(tx, userId, jahr);
    if (!current) return { existing: [], edatenIds: new Map<string, string | null>(), sparzulage: undefined };
    assertTaxYearWritable(tx, current.id);
    const rows = tx.query.entries
      .findMany({ columns: { id: true, edatenId: true }, where: (row, { eq }) => eq(row.taxYearId, current.id) })
      .sync();
    return {
      existing: readYearEntries(tx, current).entries,
      sparzulage: current.angaben.antraege.spar_zulage,
      edatenIds: new Map(rows.map(({ id, edatenId }) => [id, edatenId])),
    };
  });
  const abgerufen = new Set(result.belege.map(({ id }) => id));
  const byBelegart = Map.groupBy(result.belege, ({ belegart }) => belegart);
  const keinKalender = kalenderSumme([]);
  const previews = result.belege.map(({ id, belegart, xml }) => {
    const item = readBeleg(belegart, xml, idnr, jahr);
    if (!item.entry) {
      return {
        id,
        ...item,
        status: "nicht_uebernehmbar" as const,
        sparzulagePruefen: sparzulage === undefined ? item.sparzulagePruefen : undefined,
      };
    }
    const { parsed, ...beleg } = item;
    const { entry } = beleg;
    const amountCent = entryAmountCent(parsed, JAHRESWERTE[jahr], keinKalender);
    const sameKind = existing.filter((row): row is Existing => row.kind === entry.kind);
    const unique = sameKind.length === 1 && byBelegart.get(belegart)?.length === 1;
    const candidates = sameKind
      .flatMap((row) => {
        const source = edatenIds.get(row.id);
        if (source && source !== id && abgerufen.has(source)) return [];
        const differences = differingKeys(row.payload, entry.payload);
        const distance = Math.abs((row.amountCent ?? 0) - (amountCent ?? 0));
        const comparable =
          entry.kind === "lstb"
            ? row.kind === "lstb" && sameEmployer(row.payload.arbeitgeber_label, entry.payload.arbeitgeber_label)
            : unique;
        const priority = source === id ? -2 : !differences.length ? -1 : comparable ? distance : Infinity;
        return [{ id, row, distance, priority, equal: !differences.length }];
      })
      .toSorted((a, b) => a.distance - b.distance);
    return { id, ...beleg, candidates };
  });

  const pairs = previews
    .flatMap((item) => (item.entry ? item.candidates : []))
    .filter((pair) => Number.isFinite(pair.priority));
  const matches = new Map<string, (typeof pairs)[number]>();
  const reservedIds = new Set<string>();
  const reservedRows = new Set<Existing>();
  for (const group of Map.groupBy(
    pairs.toSorted((a, b) => a.priority - b.priority),
    (pair) => pair.priority,
  ).values()) {
    const active = group.filter(({ id, row }) => !reservedIds.has(id) && !reservedRows.has(row));
    for (const pair of active) {
      const { id, row } = pair;
      reservedIds.add(id);
      reservedRows.add(row);
      if (active.some((other) => other !== pair && (other.id === id || other.row === row))) continue;
      matches.set(id, pair);
    }
  }

  const used = new Set([...matches.values()].map(({ row }) => row));
  return {
    status: "vorschau" as const,
    vorhandeneIds: existing.map(({ id }) => id),
    belege: previews.map((item) => {
      if (!item.entry) return item;
      const { candidates, ...beleg } = item;
      const match = matches.get(beleg.id);
      const vorhanden = match ? [match.row] : candidates.map(({ row }) => row).filter((row) => !used.has(row));
      const status: "gleich" | "abweichend" | "unklar" | "neu" = match
        ? match.equal
          ? "gleich"
          : "abweichend"
        : vorhanden.length
          ? "unklar"
          : "neu";
      return { ...beleg, status, vorhanden };
    }),
  };
}

export function importEdaten(userId: string, jahr: SupportedTaxYear, { vorhandeneIds, belege }: EdatenImport): void {
  database.transaction(
    (tx) => {
      const year = findTaxYear(tx, userId, jahr) ?? insertTaxYear(tx, userId, jahr);
      assertTaxYearWritable(tx, year.id);
      const rows = tx.query.entries.findMany({ where: (row, { eq }) => eq(row.taxYearId, year.id) }).sync();
      const unseen = rows.filter(
        (row) => !vorhandeneIds.includes(row.id) && !belege.some(({ id }) => id === row.edatenId),
      );
      if (unseen.some((row) => belege.some(({ entry }) => entry.kind === row.kind)))
        throw new ConflictError(
          "Inzwischen gibt es einen neuen Eintrag dieser Art. Ruf die Bescheinigungen erneut ab.",
        );
      for (const { id: edatenId, titel, entry, ersetzt } of belege) {
        const { kind, payload } = toEntry(titel, entry);
        if (kind === "vor.kv_meldung" && ersetzt) {
          const own = rows.find((row) => row.id === ersetzt.id)?.payload;
          if (own && "wahl_cent" in own) payload.wahl_cent = own.wahl_cent;
        }
        const imported = tx.query.entries
          .findFirst({ where: (row, { and, eq }) => and(eq(row.taxYearId, year.id), eq(row.edatenId, edatenId)) })
          .sync();
        if (imported && Bun.deepEquals(imported.payload, payload)) continue;
        if (imported && imported.id !== ersetzt?.id)
          throw new ConflictError("Eine Bescheinigung wurde bereits übernommen. Ruf die Bescheinigungen erneut ab.");
        if (!ersetzt) {
          tx.insert(entries)
            .values({ taxYearId: year.id, kind, titel, payload, herkunft: "edaten", via: "web", edatenId })
            .run();
          continue;
        }
        const replaced = requireEntry(tx, year.id, ersetzt.id);
        if (replaced.kind !== kind || replaced.updatedAt.toISOString() !== ersetzt.updatedAt)
          throw new ConflictError("Ein Eintrag wurde zwischenzeitlich geändert. Ruf die Bescheinigungen erneut ab.");
        database.$client.run(
          "update entries set payload = ?, herkunft = 'edaten', via = 'web', edaten_id = ?, updated_at = ? where id = ?",
          [JSON.stringify(payload), edatenId, nextUpdatedAt(replaced.updatedAt).getTime(), replaced.id],
        );
      }
    },
    { behavior: "immediate" },
  );
}
