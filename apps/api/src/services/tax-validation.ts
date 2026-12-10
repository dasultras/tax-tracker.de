import { randomUUID } from "node:crypto";
import { isCertificateExpired, type SubmitInput } from "@tax-tracker/shared/contracts/certificate";
import type { Profile, ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { submissions } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { berechne, eingabenSha256, type TaxRef } from "@tax-tracker/shared/steuer/berechne";
import { BLOCKED_HERSTELLER_IDS, buildEst, type EstTrace } from "@tax-tracker/shared/steuer/build-est";
import { FELDER } from "@tax-tracker/shared/steuer/felder";
import { DATENART, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { database } from "../db";
import { logEvent } from "../logger";
import { ownedCertificate } from "./certificates";
import type { createDocumentService } from "./documents";
import { requireEricNotice } from "./eric-notice";
import { submitXml, validateXml, type EricMeldung } from "./eric";
import { kalenderSummeFuer } from "./kalender";
import { getCompleteProfile, readProfile } from "./profile";
import {
  allArbeitsmittel,
  assertTaxYearWritable,
  ConflictError,
  defaultAngaben,
  ensureTaxYear,
  findTaxYear,
  isValidEricCode,
  readYearEntries,
  submittingTaxYears,
  TaxYearError,
  UNCONFIRMED_ERIC_CODE,
  UNCONFIRMED_TRANSMISSION_MESSAGE,
  validationSubmissions,
  wasSent,
  yearStatus,
} from "./tax-years";

type Meldung = Pick<EricMeldung, "art" | "fehlerId" | "feldkennung" | "vordruckZeilennummer" | "text"> & {
  ref: TaxRef | null;
  label?: string;
};

type HerleitungPosten = {
  anlage: string;
  feldkennung: string;
  label: string;
  betragCent: number;
  entryIds: string[];
  posten?: Array<{ id: string; titel: string; kaufdatum: string; afaCent: number }>;
};

function uniqueIds(rows: readonly { id: string }[]): string[] {
  return [...new Set(rows.map(({ id }) => id))];
}

function herleitungItem(
  feld: { anlage: string; kennung: string; label: string },
  betragCent: number,
  entryIds: string[],
  posten?: HerleitungPosten["posten"],
): HerleitungPosten[] {
  return entryIds.length || betragCent !== 0
    ? [
        {
          anlage: feld.anlage,
          feldkennung: feld.kennung,
          label: feld.label,
          betragCent,
          entryIds,
          ...(posten ? { posten } : {}),
        },
      ]
    : [];
}

function buildHerleitung(
  jahr: SupportedTaxYear,
  eingaben: ReturnType<typeof berechne>["eingaben"],
  vorschau: ReturnType<typeof berechne>["vorschau"],
): HerleitungPosten[] {
  return [
    ...herleitungItem(FELDER.bruttoSum, vorschau.lohn.bruttoCent, uniqueIds(eingaben.lstb)),
    ...herleitungItem(FELDER.km, vorschau.werbungskosten.wegeCent, uniqueIds(eingaben.wege)),
    ...herleitungItem(
      FELDER.homeoffice,
      vorschau.werbungskosten.homeofficeCent,
      uniqueIds([...eingaben.hoRegulaer, ...eingaben.hoOhne]),
    ),
    ...herleitungItem(
      FELDER.arbeitsmittelSum,
      vorschau.werbungskosten.arbeitsmittelCent,
      uniqueIds(eingaben.arbeitsmittel),
      eingaben.arbeitsmittel.map(({ id, titel, datum, cent }) => ({ id, titel, kaufdatum: datum, afaCent: cent })),
    ),
    ...herleitungItem(
      FELDER.berufsverbandSum,
      vorschau.werbungskosten.berufsverbandCent,
      uniqueIds(eingaben.berufsverband),
    ),
    ...herleitungItem(FELDER.fortbildungSum, vorschau.werbungskosten.fortbildungCent, uniqueIds(eingaben.fortbildung)),
    ...herleitungItem(FELDER.reiseSum, vorschau.werbungskosten.reisenCent, uniqueIds(eingaben.reisen)),
    ...herleitungItem(FELDER.tage8h, vorschau.werbungskosten.verpflegungCent, uniqueIds(eingaben.verpflegung)),
    ...herleitungItem(FELDER.sonstigeSum, vorschau.werbungskosten.sonstigeCent, uniqueIds(eingaben.sonstige)),
    ...herleitungItem(
      FELDER.kapErtraege,
      vorschau.kap.ertraegeCent,
      uniqueIds([...eingaben.kapBescheinigungen, ...eingaben.kapOhneAbzug]),
    ),
    ...herleitungItem(
      jahr === 2022 ? FELDER.soWgGewinn : FELDER.soKryptoGewinn,
      vorschau.so.veraeusserungen.gewinnCent,
      uniqueIds(eingaben.soVeraeusserungen.flatMap(({ rows }) => rows)),
    ),
    ...herleitungItem(FELDER.soLeistEinkuenfte, vorschau.so.leistungen.einkuenfteCent, uniqueIds(eingaben.soZufluesse)),
    ...herleitungItem(FELDER.kistSumme, vorschau.sa.kistGezahltCent, uniqueIds(eingaben.kistPaidRows)),
    ...herleitungItem(FELDER.kistErstattet, vorschau.sa.kistErstattetCent, uniqueIds(eingaben.kistRefunds)),
    ...herleitungItem(
      jahr === 2022 ? FELDER.spendeSum2022 : FELDER.spendeSum,
      vorschau.sa.spendenGemeinnuetzigCent,
      uniqueIds(eingaben.spenden.filter(({ payload }) => payload.empfaenger_art === "gemeinnuetzig")),
    ),
    ...herleitungItem(
      jahr === 2022 ? FELDER.parteiSum2022 : FELDER.parteiSum,
      vorschau.sa.spendenParteiCent,
      uniqueIds(eingaben.spenden.filter(({ payload }) => payload.empfaenger_art === "partei")),
    ),
    ...herleitungItem(
      FELDER.kvAn,
      vorschau.vor.basisKvPvCent,
      uniqueIds([
        ...eingaben.lstb.filter(({ payload }) => payload.kv_an_cent > 0 || payload.pv_an_cent > 0),
        ...eingaben.kvMeldungen,
      ]),
    ),
    ...herleitungItem(
      FELDER.avAn,
      vorschau.vor.sonstigeVorsorgeCent,
      uniqueIds([
        ...eingaben.lstb.filter(({ payload }) => payload.av_an_cent > 0),
        ...eingaben.versicherungen,
        ...eingaben.kvMeldungen.filter(({ payload }) => (payload.wahl_cent ?? 0) > 0),
      ]),
    ),
    ...herleitungItem(FELDER.lohnersatzInlSum, vorschau.lohnersatzCent, uniqueIds(eingaben.lohnersatz)),
  ];
}

function profileStrings(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  if (value && typeof value === "object") return Object.values(value).flatMap(profileStrings);
  return [];
}

export function profileRedactionValues(profile: ProfileDraft): string[] {
  const { staetten, ...rest } = profile;
  const staettenPrivate = staetten.map(({ label, strasse, plz, ort }) => ({ label, strasse, plz, ort }));
  const raw = [
    ...profileStrings(rest),
    ...profileStrings(staettenPrivate),
    profile.person.geburtsdatum?.split("-").toReversed().join(".") ?? "",
    profile.adresse.ort?.slice(0, 20) ?? "",
  ];
  return [
    ...new Set(
      raw.flatMap((value) => {
        const normalized = value.replace(/\s+/g, " ").trim();
        const compact = normalized.replace(/\s+/g, "");
        return compact && compact !== normalized ? [normalized, compact] : normalized ? [normalized] : [];
      }),
    ),
  ].toSorted((a, b) => b.length - a.length);
}

export function redactMeldungen(meldungen: readonly EricMeldung[], trace: EstTrace, profile: Profile): Meldung[] {
  const values = profileRedactionValues(profile);
  const metadata = (value: string | undefined, format: RegExp) =>
    value &&
    format.test(value) &&
    !values.some((secret) => secret === value || (secret.length >= 4 && value.includes(secret)))
      ? value
      : undefined;

  return meldungen.map((meldung) => {
    const path = meldung.feldidentifikator;
    const field = path?.match(/\/(E\d{7}|StNr|ID)\[\d+\]$/)?.[1] ?? meldung.feldkennung;
    const target =
      (path ? trace[path] : undefined) ??
      (field ? trace[field] : undefined) ??
      (/steuernummer|stnr|^10010$/i.test(meldung.fehlerId ?? "")
        ? { klasse: "B", ref: { profile: "stnr13" }, label: FELDER.stnr13.label }
        : undefined);
    const fehlerId = metadata(meldung.fehlerId, /^(?:\d{1,9}|[a-zA-Z][a-zA-Z0-9]{0,59})$/);
    const feldkennung = metadata(field, /^E\d{7}$/);
    const vordruckZeilennummer = metadata(meldung.vordruckZeilennummer, /^\d{1,15}[a-z]?$/);
    const fieldLabel = target?.ref ? target.label : undefined;
    // INVARIANT: raw ERiC free text may contain formatted Class B values even on Class C rules, so never persist or return it.
    const text = `ELSTER meldet ${meldung.art === "fehler" ? "einen Fehler" : "einen Hinweis"}${fieldLabel ? ` zu „${fieldLabel}“` : ""}${fehlerId ? ` (${fehlerId})` : ""}${vordruckZeilennummer ? ` in Zeile ${vordruckZeilennummer}` : ""}.`;
    return {
      art: meldung.art,
      fehlerId,
      feldkennung,
      vordruckZeilennummer,
      text,
      ref: target?.ref ?? null,
      label: fieldLabel,
    };
  });
}

function readValidation<P extends Profile | null>(userId: string, jahr: SupportedTaxYear, profile: P) {
  return database.transaction((tx) => {
    const year = findTaxYear(tx, userId, jahr);
    const kalender = kalenderSummeFuer(tx, userId, jahr, profile ?? readProfile(tx, userId));
    const entries = year ? readYearEntries(tx, year, kalender) : [];
    const equipment = allArbeitsmittel(tx, userId);
    const angaben = year?.angaben ?? defaultAngaben;
    const { eingaben, vorschau, fehler, hinweise } = berechne(jahr, profile, { angaben }, entries, equipment, kalender);
    const hash = eingabenSha256(jahr, profile, angaben, entries, equipment, kalender);
    const validations = year ? validationSubmissions(tx, year.id) : [];
    const transmissions = year
      ? tx.query.submissions
          .findMany({
            where: (row, { and, eq, ne }) => and(eq(row.taxYearId, year.id), ne(row.mode, "validiere")),
            orderBy: (row, { desc }) => [desc(row.createdAt), desc(row.id)],
          })
          .sync()
      : [];
    const transmission = transmissions.find(({ mode, ericCode }) => mode === "sende" && isValidEricCode(ericCode));
    const testTransmission = transmissions.find(
      ({ mode, ericCode }) => mode === "sende_test" && ericCode !== UNCONFIRMED_ERIC_CODE,
    );
    const unconfirmedTransmission = transmissions.some(
      ({ mode, ericCode }) => mode === "sende" && ericCode === UNCONFIRMED_ERIC_CODE,
    );
    const latest = validations[0];
    const status = year ? yearStatus(tx, year.id, validations, profile && !fehler.length ? hash : null) : "entwurf";
    const submission = latest ? serializeSubmission(latest, hash) : null;
    const refs = [...fehler, ...hinweise, ...(submission?.stale === false ? submission.meldungen : [])];
    const referenced = new Set(refs.flatMap(({ ref }) => (ref && "entryIds" in ref ? ref.entryIds : [])));
    const otherEntries = equipment.filter(({ id, taxYearId }) => referenced.has(id) && taxYearId !== year?.id);
    const otherYears = otherEntries.length
      ? tx.query.taxYears
          .findMany({
            where: (row, { eq }) => eq(row.userId, userId),
            columns: { id: true, jahr: true },
          })
          .sync()
      : [];
    const entryLinks = Object.fromEntries([
      ...entries.filter(({ id }) => referenced.has(id)).map(({ id, kind }) => [id, { kind, jahr }] as const),
      ...otherEntries.map(
        ({ id, kind, taxYearId }) =>
          [id, { kind, jahr: otherYears.find((item) => item.id === taxYearId)?.jahr ?? jahr }] as const,
      ),
    ]);
    return {
      eingaben,
      hash,
      view: {
        status,
        hasProfile: profile !== null,
        submission,
        transmission: transmission ? serializeSubmission(transmission, hash) : null,
        testTransmission: testTransmission ? serializeSubmission(testTransmission, hash) : null,
        unconfirmedTransmission: unconfirmedTransmission ? UNCONFIRMED_TRANSMISSION_MESSAGE : null,
        vorschau,
        herleitung: buildHerleitung(jahr, eingaben, vorschau),
        serverMeldungen: { fehler, hinweise },
        entryLinks,
      },
    };
  });
}

function serializeSubmission(row: typeof submissions.$inferSelect, currentHash: string) {
  const { id, mode, datenart, ticket, ericCode, createdAt, eingabenSha256: savedHash } = row;
  const meldungen = row.meldungen as (Meldung | { source: "server"; art: string })[];
  return {
    id,
    mode,
    datenart,
    ticket,
    ericCode,
    createdAt: createdAt.toISOString(),
    meldungen: meldungen.filter((meldung): meldung is Meldung => !("source" in meldung)),
    stale: savedHash !== currentHash,
    valid: isValidEricCode(ericCode) && meldungen.every(({ art }) => art !== "fehler"),
    telenummer: row.telenummer,
    transferticket: row.transferticket,
    protokollDocumentId: row.protokollDocumentId,
  };
}

export async function getValidation(userId: string, jahr: SupportedTaxYear) {
  return readValidation(userId, jahr, await getCompleteProfile(userId)).view;
}

async function runEric(jahr: SupportedTaxYear, xml: string, preview: boolean) {
  try {
    const result = await validateXml({ xml, datenartVersion: DATENART[jahr], preview, pruefeHinweise: !preview });
    if (isValidEricCode(result.code) || result.code === 610001002) return result;
    logEvent("error", "tax_validation_failed", { code: String(result.code) });
  } catch {
    logEvent("error", "tax_validation_unavailable");
    throw new TaxYearError(502, "ELSTER ist gerade nicht erreichbar. Versuch es später erneut.");
  }
  throw new TaxYearError(500, "Die Erklärung konnte nicht verarbeitet werden.");
}

export async function validateTaxYear(userId: string, jahr: SupportedTaxYear) {
  requireEricNotice(userId);
  const profile = await getCompleteProfile(userId);
  if (!profile) throw new TaxYearError(422, "Vervollständige zuerst dein Steuerprofil.");
  const year = ensureTaxYear(userId, jahr);
  const { eingaben, hash, view } = readValidation(userId, jahr, profile);
  const ticket = randomUUID().replaceAll("-", "");
  const { xml, trace } = buildEst(jahr, eingaben, ticket, "validiere");
  const result = await runEric(jahr, xml, false);
  const meldungen = redactMeldungen(
    [
      ...result.fehler.map((meldung): EricMeldung => ({ ...meldung, art: "fehler" })),
      ...result.hinweise.map((meldung): EricMeldung => ({ ...meldung, art: "hinweis" })),
    ],
    trace,
    profile,
  );

  const currentProfile = await getCompleteProfile(userId);
  const row = database.transaction(
    (tx) => {
      if (findTaxYear(tx, userId, jahr)?.id !== year.id) {
        throw new TaxYearError(409, "Das Steuerjahr wurde während der Prüfung geändert.");
      }
      return tx
        .insert(submissions)
        .values({
          taxYearId: year.id,
          mode: "validiere",
          datenart: DATENART[jahr],
          eingabenSha256: hash,
          ticket,
          ericCode: result.code,
          meldungen: [
            ...meldungen,
            ...view.serverMeldungen.fehler.map(({ code }) => ({ code, art: "fehler", source: "server" })),
          ],
        })
        .returning()
        .get();
    },
    { behavior: "immediate" },
  );
  const current = readValidation(userId, jahr, currentProfile);
  return {
    status: current.view.status,
    vorschau: current.view.vorschau,
    serverMeldungen: current.view.serverMeldungen,
    submission: serializeSubmission(row, current.hash),
    valid: isValidEricCode(result.code) && result.fehler.length === 0 && view.serverMeldungen.fehler.length === 0,
  };
}

export async function previewTaxYear(userId: string, jahr: SupportedTaxYear) {
  requireEricNotice(userId);
  function assertPreviewAvailable() {
    const year = findTaxYear(database, userId, jahr);
    if (year && wasSent(database, year.id)) throw new ConflictError("Nutze das archivierte Übertragungsprotokoll.");
  }

  const profile = await getCompleteProfile(userId);
  if (!profile) throw new TaxYearError(422, "Vervollständige zuerst dein Steuerprofil.");
  assertPreviewAvailable();
  const { eingaben, view } = readValidation(userId, jahr, profile);
  if (view.serverMeldungen.fehler.length) throw new TaxYearError(422, "Korrigiere zuerst die offenen Fehler.");
  const ticket = randomUUID().replaceAll("-", "");
  const { xml } = buildEst(jahr, eingaben, ticket, "validiere");
  const result = await runEric(jahr, xml, true);
  assertPreviewAvailable();
  if (!isValidEricCode(result.code) || result.fehler.length) {
    throw new TaxYearError(422, "Prüfe die Erklärung mit ELSTER und korrigiere die gemeldeten Fehler.");
  }
  const pdf = Buffer.from(result.pdfBase64 ?? "", "base64");
  if (pdf.subarray(0, 5).toString() !== "%PDF-")
    throw new TaxYearError(502, "ELSTER hat keine PDF-Vorschau geliefert.");
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="tax-tracker-vorschau-${jahr}.pdf"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// UPSTREAM: ERIC_TRANSFER_ERR_XML_THEADER and ERIC_TRANSFER_ERR_XML_NHEADER carry transfer return codes.
const TRANSFER_HEADER_ERRORS = new Set([610101210, 610101292]);
// UPSTREAM: communication, send, no-response, timeout and unspecified transfer errors may occur after delivery.
const UNCONFIRMED_TRANSFER_CODES = new Set([610101200, 610101271, 610101279, 610101283, 610101291]);

function transferFailure(code: number, returncodeTH: string | undefined): Meldung {
  const rc = returncodeTH && /^\d{1,12}$/.test(returncodeTH) ? returncodeTH : undefined;
  logEvent("error", "elster_submit_failed", { code: rc ? `${code}/${rc}` : String(code) });
  return {
    art: "fehler",
    fehlerId: rc ?? String(code),
    text: TRANSFER_HEADER_ERRORS.has(code)
      ? `ELSTER hat die Übermittlung abgelehnt${rc ? ` (Rückgabecode ${rc})` : ""}. Versuch es später erneut.`
      : `Die Übermittlung ist fehlgeschlagen (ERiC-Code ${code}). Versuch es später erneut.`,
    ref: null,
  };
}

async function archiveProtocol(
  documents: ReturnType<typeof createDocumentService>,
  userId: string,
  filename: string,
  pdfBase64: string | undefined,
): Promise<string | null> {
  const pdf = Buffer.from(pdfBase64 ?? "", "base64");
  if (pdf.subarray(0, 5).toString() !== "%PDF-") {
    logEvent("warn", "elster_protocol_missing");
    return null;
  }
  try {
    const { document } = await documents.uploadDocument(
      userId,
      new File([pdf], filename, { type: "application/pdf" }),
      "B",
    );
    return document.id;
  } catch {
    // WHY: the transmission already happened, so its submission row must be stored even without the protocol.
    logEvent("error", "elster_protocol_archive_failed");
    return null;
  }
}

declare const BAKED_ERIC_HERSTELLER_ID: string | undefined;

export function resolveHerstellerId(
  env: Record<string, string | undefined> = process.env,
  builtin: string | undefined = typeof BAKED_ERIC_HERSTELLER_ID === "string" ? BAKED_ERIC_HERSTELLER_ID : undefined,
): string | undefined {
  const id = parseEnv(env).ERIC_HERSTELLER_ID ?? (builtin || undefined);
  return id && !BLOCKED_HERSTELLER_IDS.has(id) ? id : undefined;
}

export async function submitTaxYear(
  userId: string,
  jahr: SupportedTaxYear,
  { mode, certificateId, pin }: SubmitInput,
  documents: ReturnType<typeof createDocumentService>,
) {
  requireEricNotice(userId);
  const profile = await getCompleteProfile(userId);
  if (!profile) throw new TaxYearError(422, "Vervollständige zuerst dein Steuerprofil.");
  const herstellerId = resolveHerstellerId();
  if (!herstellerId) throw new TaxYearError(503, "Die Übermittlung ist auf diesem Server noch nicht eingerichtet.");
  const certificate = ownedCertificate(userId, certificateId);
  if (isCertificateExpired(certificate.validUntil)) throw new TaxYearError(422, "Das Zertifikat ist abgelaufen.");
  if (certificate.test && mode === "sende")
    throw new TaxYearError(422, "Mit einem Testzertifikat ist nur eine Testübermittlung möglich.");

  const year = ensureTaxYear(userId, jahr);
  const { eingaben, hash, view } = readValidation(userId, jahr, profile);
  if (view.serverMeldungen.fehler.length) throw new TaxYearError(422, "Korrigiere zuerst die offenen Fehler.");
  const ticket = randomUUID().replaceAll("-", "");
  const { xml, trace } = buildEst(jahr, eingaben, ticket, mode, herstellerId);
  const attempt = database.transaction(
    (tx) => {
      assertTaxYearWritable(tx, year.id);
      return tx
        .insert(submissions)
        .values({
          taxYearId: year.id,
          mode,
          datenart: DATENART[jahr],
          eingabenSha256: hash,
          ticket,
          ericCode: UNCONFIRMED_ERIC_CODE,
          meldungen: [],
        })
        .returning()
        .get();
    },
    { behavior: "immediate" },
  );
  submittingTaxYears.add(year.id);
  try {
    const result = await submitXml({
      xml,
      datenartVersion: DATENART[jahr],
      pfxEncBase64: Buffer.from(certificate.pfxEnc).toString("base64"),
      pin,
      userId,
    }).catch((error: unknown) => {
      const rejectedBeforeSend = error instanceof TaxYearError && (error.status === 422 || error.status === 503);
      if (mode === "sende" && !rejectedBeforeSend) throw new ConflictError(UNCONFIRMED_TRANSMISSION_MESSAGE);
      database.$client.run("delete from submissions where id = ?", [attempt.id]);
      throw error;
    });
    if (mode === "sende" && UNCONFIRMED_TRANSFER_CODES.has(result.code))
      throw new ConflictError(UNCONFIRMED_TRANSMISSION_MESSAGE);
    const valid = isValidEricCode(result.code) && result.fehler.length === 0;
    const meldungen = redactMeldungen(
      [
        ...result.fehler.map((meldung): EricMeldung => ({ ...meldung, art: "fehler" })),
        ...result.hinweise.map((meldung): EricMeldung => ({ ...meldung, art: "hinweis" })),
      ],
      trace,
      profile,
    );
    if (!valid && !result.fehler.length) meldungen.push(transferFailure(result.code, result.returncodeTH));
    // INVARIANT: an accepted send must survive a failure while archiving its protocol.
    const row = {
      ...attempt,
      ericCode: result.code,
      meldungen,
      telenummer: result.telenummer ?? null,
      transferticket: result.transferticket ?? null,
    };
    database.$client.run(
      "update submissions set eric_code = ?, meldungen = ?, telenummer = ?, transferticket = ? where id = ?",
      [row.ericCode, JSON.stringify(meldungen), row.telenummer, row.transferticket, row.id],
    );
    if (valid) {
      const protokollDocumentId = await archiveProtocol(
        documents,
        userId,
        `elster-protokoll-${jahr}-${mode}-${ticket.slice(0, 8)}.pdf`,
        result.pdfBase64,
      );
      if (protokollDocumentId) {
        database.$client.run("update submissions set protokoll_document_id = ? where id = ?", [
          protokollDocumentId,
          row.id,
        ]);
        row.protokollDocumentId = protokollDocumentId;
      }
    }
    const current = readValidation(userId, jahr, profile);
    return { status: current.view.status, valid, submission: serializeSubmission(row, current.hash) };
  } finally {
    submittingTaxYears.delete(year.id);
  }
}
