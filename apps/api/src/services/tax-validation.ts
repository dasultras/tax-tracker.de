import { randomUUID } from "node:crypto";
import {
  UNCONFIRMED_ERIC_CODE,
  USER_CONFIRMED_ERIC_CODE,
  USER_NOT_RECEIVED_ERIC_CODE,
  type SubmitInput,
} from "@tax-tracker/shared/contracts/certificate";
import type { EricMeldung, ValidationReport } from "@tax-tracker/shared/contracts/eric";
import type { Profile, ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { isYearQuestionOpen, yearProgress, type YearQuestion } from "@tax-tracker/shared/contracts/tax-year";
import { submissions } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import type { TaxRef } from "@tax-tracker/shared/steuer/berechne";
import { BLOCKED_HERSTELLER_IDS, buildEst, mapEstFields, type EstTrace } from "@tax-tracker/shared/steuer/build-est";
import { FELDER } from "@tax-tracker/shared/steuer/felder";
import { kapHelp, waiverHelp } from "@tax-tracker/shared/year-help";
import { DATENART, steuerjahrAbgeschlossen, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { database } from "../db";
import { logEvent } from "../logger";
import { usableCertificate } from "./certificates";
import type { createDocumentService } from "./documents";
import { requireEricNotice } from "./eric-notice";
import { submitXml, validateXml } from "./eric";
import { sealSubmissionProfile } from "./profile";
import {
  assertTaxYearWritable,
  ConflictError,
  ensureTaxYear,
  findTaxYear,
  isValidEricCode,
  loadYear,
  previousYearContext,
  submittingTaxYears,
  TaxYearError,
  UNCONFIRMED_TRANSMISSION_MESSAGE,
  wasSent,
  type YearReader,
} from "./tax-years";

type Meldung = Pick<EricMeldung, "art" | "fehlerId" | "feldkennung" | "vordruckZeilennummer" | "text"> & {
  ref: TaxRef | null;
  label?: string;
};

function profileStrings(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  if (value && typeof value === "object") return Object.values(value).flatMap(profileStrings);
  return [];
}

export function profileRedactionValues(profile: ProfileDraft): string[] {
  const { staetten, adressen, ...rest } = profile;
  const staettenPrivate = staetten.map(({ label, strasse, plz, ort }) => ({ label, strasse, plz, ort }));
  const raw = [
    ...profileStrings(rest),
    ...adressen.flatMap(({ strasse, hausnr, hausnr_zusatz, ergaenzung, plz, plz_ausland, ort, staat }) =>
      profileStrings([strasse, hausnr, hausnr_zusatz, ergaenzung, plz, plz_ausland, ort, ort?.slice(0, 20), staat]),
    ),
    ...profileStrings(staettenPrivate),
    profile.person.geburtsdatum?.split("-").toReversed().join(".") ?? "",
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

function redactMeldungen(
  { fehler, hinweise }: Pick<ValidationReport, "fehler" | "hinweise">,
  trace: EstTrace,
  profile: Profile,
): Meldung[] {
  const values = profileRedactionValues(profile);
  const metadata = (value: string | undefined, format: RegExp) =>
    value &&
    format.test(value) &&
    !values.some((secret) => secret === value || (secret.length >= 4 && value.includes(secret)))
      ? value
      : undefined;

  function redact(meldung: EricMeldung, art: EricMeldung["art"]): Meldung {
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
    const text = `ELSTER meldet ${art === "fehler" ? "einen Fehler" : "einen Hinweis"}${fieldLabel ? ` zu „${fieldLabel}“` : ""}${fehlerId ? ` (${fehlerId})` : ""}${vordruckZeilennummer ? ` in Zeile ${vordruckZeilennummer}` : ""}.`;
    return {
      art,
      fehlerId,
      feldkennung,
      vordruckZeilennummer,
      text,
      ref: target?.ref ?? null,
      label: fieldLabel,
    };
  }
  return [
    ...fehler.map((meldung) => redact(meldung, "fehler")),
    ...hinweise.map((meldung) => redact(meldung, "hinweis")),
  ];
}

function readValidation(userId: string, jahr: SupportedTaxYear) {
  return database.transaction((tx) => readYearValidation(tx, userId, jahr));
}

export function readYearValidation(tx: YearReader, userId: string, jahr: SupportedTaxYear) {
  const state = loadYear(tx, userId, jahr);
  const { entries, equipment, result, status, history, latest, transmission } = state;
  const hash = state.hash();
  const { eingaben, vorschau, hinweise } = result;
  const { previous, sparzulageHinweis } = transmission ? {} : previousYearContext(tx, userId, jahr, eingaben.angaben);
  const relevant: YearQuestion[] = ["beruf"];
  if (result.bescheinigtCent > 0) relevant.push("kap");
  if (eingaben.lstb.length) relevant.push("elstam_freibetrag");
  if (previous?.antraege.verlustfeststellung) relevant.push("verlust.vortrag_festgestellt");
  const progress = yearProgress(eingaben.angaben, relevant, result.kapContext);
  const offen = transmission ? [] : progress.offen;
  // WHY: a transmitted year can no longer be corrected, so checks added later must not report errors for it.
  const fehler = transmission ? [] : result.fehler;
  const { herleitung } = mapEstFields(jahr, eingaben);
  const testTransmission = history.find(
    ({ mode, ericCode }) => mode === "sende_test" && ericCode !== UNCONFIRMED_ERIC_CODE,
  );
  const unconfirmedTransmission = history.find(
    ({ mode, ericCode }) => mode === "sende" && ericCode === UNCONFIRMED_ERIC_CODE,
  );
  const locked = transmission || unconfirmedTransmission || (state.year && submittingTaxYears.has(state.year.id));
  const submission = latest ? serializeSubmission(latest, hash) : null;
  const refs = [...fehler, ...hinweise, ...(submission?.stale === false ? submission.meldungen : [])];
  const referenced = new Set(refs.flatMap(({ ref }) => (ref && "entryIds" in ref ? ref.entryIds : [])));
  const entryLinks = Object.fromEntries([
    ...entries.filter(({ id }) => referenced.has(id)).map(({ id, kind }) => [id, { kind, jahr }] as const),
    ...equipment
      .filter(({ id, taxYearId }) => referenced.has(id) && taxYearId !== state.year?.id)
      .map(({ id, kind, jahr: sourceYear }) => [id, { kind, jahr: sourceYear }] as const),
  ]);
  return {
    eingaben,
    entries,
    hash,
    locked: Boolean(locked),
    view: {
      status,
      kirchensteuer: locked ? undefined : result.kirchensteuer,
      jahrescheck: {
        relevant,
        offen,
        abschnitte: progress.abschnitte,
        ...result.kapContext,
        sparzulageHinweis: locked ? undefined : sparzulageHinweis,
        bescheinigtCent: result.bescheinigtCent,
        beruf:
          offen.includes("beruf") && previous && !isYearQuestionOpen(previous, "beruf") ? previous.beruf : undefined,
        hilfen: {
          elstam_freibetrag: `Prüfe „Freibetrag“ auf der Lohnabrechnung ${jahr}. Ein Betrag für Werbungskosten kann zur Abgabe verpflichten. Die Zahl der Kinderfreibeträge steht separat.`,
          vortrag_festgestellt: `Prüfe den Feststellungsbescheid zum 31.12.${jahr - 1}. Der Antrag allein reicht nicht.`,
          ...(vorschau.kap.eintraege ? kapHelp : {}),
          ...waiverHelp,
        },
      },
      filingBlocked: steuerjahrAbgeschlossen(jahr)
        ? null
        : `Du kannst die Erklärung für ${jahr} ab dem 1. Januar ${jahr + 1} an ELSTER übermitteln. Prüfung und PDF-Vorschau sind schon möglich.`,
      hasProfile: eingaben.profile !== null,
      eingabenSha256: hash,
      recheckBeforeSend:
        status === "entwurf" && history.some((row) => row.mode !== "sende" && row.eingabenSha256 !== hash)
          ? "Prüfe die Erklärung erneut mit ELSTER, bevor du sie verbindlich sendest."
          : null,
      submission,
      transmission: transmission ? serializeSubmission(transmission, hash) : null,
      testTransmission: testTransmission ? serializeSubmission(testTransmission, hash) : null,
      releasedTransmissions: history
        .filter(({ mode, ericCode }) => mode === "sende" && ericCode === USER_NOT_RECEIVED_ERIC_CODE)
        .map(({ ticket, createdAt }) => ({ ticket, createdAt: createdAt.toISOString() })),
      unconfirmedTransmission: unconfirmedTransmission
        ? { id: unconfirmedTransmission.id, createdAt: unconfirmedTransmission.createdAt.toISOString() }
        : null,
      vorschau,
      herleitung: herleitung.map((field) =>
        field.feldkennung === FELDER.arbeitsmittelSum.kennung
          ? {
              ...field,
              posten: eingaben.arbeitsmittel.map(({ id, titel, datum, cent }) => ({
                id,
                titel,
                kaufdatum: datum,
                afaCent: cent,
              })),
            }
          : { ...field, posten: undefined },
      ),
      serverMeldungen: { fehler, hinweise },
      entryLinks,
    },
  };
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
    valid:
      (isValidEricCode(ericCode) || (mode === "sende" && ericCode === USER_CONFIRMED_ERIC_CODE)) &&
      meldungen.every(({ art }) => art !== "fehler"),
    telenummer: row.telenummer,
    transferticket: row.transferticket,
    protokollDocumentId: row.protokollDocumentId,
  };
}

export async function getValidation(userId: string, jahr: SupportedTaxYear) {
  return readValidation(userId, jahr).view;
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
  const { eingaben, hash, view } = readValidation(userId, jahr);
  const { profile } = eingaben;
  if (!profile) throw new TaxYearError(422, "Vervollständige zuerst dein Steuerprofil.", "profile");
  const missingProceeds = view.serverMeldungen.fehler.find(({ code }) => code === "krypto-ausserhalb-frist");
  if (missingProceeds) throw new TaxYearError(422, missingProceeds.text, "krypto-ausserhalb-frist");
  const year = ensureTaxYear(userId, jahr);
  assertTaxYearWritable(database, year.id);
  const ticket = randomUUID().replaceAll("-", "");
  const { xml, trace } = buildEst(jahr, { ...eingaben, profile }, ticket, "validiere");
  const result = await runEric(jahr, xml, false);
  const meldungen = redactMeldungen(result, trace, profile);

  const row = database.transaction(
    (tx) => {
      if (findTaxYear(tx, userId, jahr)?.id !== year.id) {
        throw new TaxYearError(409, "Das Steuerjahr wurde während der Prüfung geändert.");
      }
      assertTaxYearWritable(tx, year.id);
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
  const current = readValidation(userId, jahr);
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

  const { eingaben, view } = readValidation(userId, jahr);
  const { profile } = eingaben;
  if (!profile) throw new TaxYearError(422, "Vervollständige zuerst dein Steuerprofil.");
  assertPreviewAvailable();
  if (view.serverMeldungen.fehler.length) throw new TaxYearError(422, "Korrigiere zuerst die offenen Fehler.");
  const ticket = randomUUID().replaceAll("-", "");
  const { xml } = buildEst(jahr, { ...eingaben, profile }, ticket, "validiere");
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

export function requireHerstellerId(): string {
  const herstellerId = resolveHerstellerId();
  if (!herstellerId) throw new TaxYearError(503, "Die Übermittlung ist auf diesem Server noch nicht eingerichtet.");
  return herstellerId;
}

export async function submitTaxYear(
  userId: string,
  jahr: SupportedTaxYear,
  { mode, certificateId, pin, eingabenSha256: confirmedHash }: SubmitInput,
  documents: ReturnType<typeof createDocumentService>,
) {
  requireEricNotice(userId);
  const { eingaben, hash, view } = readValidation(userId, jahr);
  const { profile } = eingaben;
  if (view.filingBlocked) throw new ConflictError(view.filingBlocked);
  if (mode === "sende" && view.recheckBeforeSend) throw new ConflictError(view.recheckBeforeSend);
  if (hash !== confirmedHash) {
    throw new ConflictError("Die Angaben wurden geändert. Prüfe die aktuelle Erklärung vor der Übermittlung.");
  }
  if (!profile) throw new TaxYearError(422, "Vervollständige zuerst dein Steuerprofil.");
  const herstellerId = requireHerstellerId();
  const certificate = usableCertificate(userId, certificateId);
  if (certificate.test && mode === "sende")
    throw new TaxYearError(422, "Mit einem Testzertifikat ist nur eine Testübermittlung möglich.");

  const year = ensureTaxYear(userId, jahr);
  if (view.serverMeldungen.fehler.length) throw new TaxYearError(422, "Korrigiere zuerst die offenen Fehler.");
  const ticket = randomUUID().replaceAll("-", "");
  const { xml, trace } = buildEst(jahr, { ...eingaben, profile }, ticket, mode, herstellerId);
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
          profileEnc: mode === "sende" ? sealSubmissionProfile(userId, ticket, profile) : null,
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
    const meldungen = redactMeldungen(result, trace, profile);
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
      "update submissions set eric_code = ?, meldungen = ?, telenummer = ?, transferticket = ?, profile_enc = ? where id = ?",
      [
        row.ericCode,
        JSON.stringify(meldungen),
        row.telenummer,
        row.transferticket,
        isValidEricCode(result.code) ? attempt.profileEnc : null,
        row.id,
      ],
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
    const current = readValidation(userId, jahr);
    return { status: current.view.status, valid, submission: serializeSubmission(row, current.hash) };
  } finally {
    submittingTaxYears.delete(year.id);
  }
}
