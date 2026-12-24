import type { EdatenImport, EdatenZugang } from "@tax-tracker/shared/contracts/edaten";
import type { BelegFehler } from "@tax-tracker/shared/contracts/eric";
import { entries } from "@tax-tracker/shared/db/schema";
import { belegTitel, mapBeleg, type Beleg } from "@tax-tracker/shared/steuer/edaten";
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
  "081005221": "Mit einem Testzertifikat gibt ELSTER hier keine Belege heraus.",
  "081005223":
    "Dein ELSTER-Konto ist nicht auf deine Steuer-ID registriert. Für den Abruf brauchst du ein persönliches Konto mit Steuer-ID bei Mein ELSTER.",
  "080070313": ANDERE_PERSON,
  "371015218": ANDERE_PERSON,
};

type Uebernahmestatus = "neu" | "vorhanden" | "geaendert" | "uebernommen";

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

function readBeleg(belegart: string, xml: string | null, idnr: string): Beleg {
  const unreadable = (grund: string): Beleg => {
    logEvent("error", "edaten_unreadable");
    return { titel: belegTitel(belegart), entry: null, grund, nichtUebernommen: [] };
  };
  if (xml === null)
    return unreadable("Der Inhalt fehlt oder ist beschädigt. Versuch es später erneut oder trag die Werte selbst ein.");
  try {
    const beleg = mapBeleg(xml, idnr);
    if (beleg.entry) toEntry(beleg.titel, beleg.entry);
    return beleg;
  } catch {
    return unreadable("Die App kann diesen Beleg nicht lesen. Trag die Werte selbst ein.");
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

  const { existing, edatenIds } = database.transaction((tx) => {
    const current = findTaxYear(tx, userId, jahr);
    if (!current) return { existing: [], edatenIds: new Map<string, string | null>() };
    const rows = tx.query.entries
      .findMany({ columns: { id: true, edatenId: true }, where: (row, { eq }) => eq(row.taxYearId, current.id) })
      .sync();
    return {
      existing: readYearEntries(tx, current).entries,
      edatenIds: new Map(rows.map(({ id, edatenId }) => [id, edatenId])),
    };
  });
  const abgerufen = new Set(result.belege.map(({ id }) => id));
  return {
    status: "vorschau" as const,
    vorhandeneIds: existing.map(({ id }) => id),
    belege: result.belege.map(({ id, belegart, xml }) => {
      const beleg = readBeleg(belegart, xml, idnr);
      if (!beleg.entry) return { id, ...beleg, status: "nicht_uebernehmbar" as const };
      const { titel, entry } = beleg;
      const imported = existing.find((row) => edatenIds.get(row.id) === id);
      const vorhanden = imported
        ? [imported]
        : existing.filter((row) => row.kind === entry.kind && !abgerufen.has(edatenIds.get(row.id) ?? ""));
      const status: Uebernahmestatus = imported
        ? Bun.deepEquals(imported.payload, entry.payload)
          ? "uebernommen"
          : "geaendert"
        : vorhanden.length
          ? "vorhanden"
          : "neu";
      const amountCent = entryAmountCent(toEntry(titel, entry), JAHRESWERTE[jahr], kalenderSumme([]));
      return { id, ...beleg, amountCent, status, vorhanden };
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
        throw new ConflictError("Inzwischen gibt es einen neuen Eintrag dieser Art. Ruf die Belege erneut ab.");
      for (const { id: edatenId, titel, entry, ersetzt } of belege) {
        const { kind, payload } = toEntry(titel, entry);
        const imported = tx.query.entries
          .findFirst({ where: (row, { and, eq }) => and(eq(row.taxYearId, year.id), eq(row.edatenId, edatenId)) })
          .sync();
        if (imported && Bun.deepEquals(imported.payload, payload)) continue;
        if (imported && imported.id !== ersetzt?.id)
          throw new ConflictError("Ein Beleg wurde bereits übernommen. Ruf die Belege erneut ab.");
        if (!ersetzt) {
          tx.insert(entries)
            .values({ taxYearId: year.id, kind, titel, payload, herkunft: "edaten", via: "web", edatenId })
            .run();
          continue;
        }
        const replaced = requireEntry(tx, year.id, ersetzt.id);
        if (replaced.kind !== kind || replaced.updatedAt.toISOString() !== ersetzt.updatedAt)
          throw new ConflictError("Ein Eintrag wurde zwischenzeitlich geändert. Ruf die Belege erneut ab.");
        database.$client.run(
          "update entries set titel = ?, payload = ?, herkunft = 'edaten', via = 'web', edaten_id = ?, updated_at = ? where id = ?",
          [titel, JSON.stringify(payload), edatenId, nextUpdatedAt(replaced.updatedAt).getTime(), replaced.id],
        );
      }
    },
    { behavior: "immediate" },
  );
}
