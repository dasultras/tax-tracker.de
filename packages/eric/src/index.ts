import { FFIType, JSCallback, ptr, toArrayBuffer, type Pointer } from "bun:ffi";
import { PIN_PATTERN } from "@tax-tracker/shared/contracts/certificate";
import { DATENART, steuerjahrAbgeschlossen } from "@tax-tracker/shared/steuer/jahreswerte";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getLibrary, resolveLibDir } from "./ffi";
import { ERIC, codeName } from "./codes";
import { toCString } from "./cstring";
import {
  decodeXmlBytes,
  parseBelegAbholung,
  parseBelegAnfrage,
  parseFinanzamtLandNummern,
  parseFinanzaemter,
  parseReturncodes,
  parseVorgangXml,
  parseZertifikatEigenschaften,
  type BelegVerweis,
  type Meldung,
  type ZertifikatEigenschaften,
} from "./parse";

export { ERIC, codeName, parseBelegAbholung, parseBelegAnfrage, parseReturncodes, parseVorgangXml };
export type { BelegVerweis, Meldung, ZertifikatEigenschaften };

/** Bearbeitungsflags aus include/eric_types.h (eric_bearbeitung_flag_t). */
export const Flag = {
  VALIDIERE: 1 << 1,
  SENDE: 1 << 2,
  DRUCKE: 1 << 5,
  PRUEFE_HINWEISE: 1 << 7,
  VALIDIERE_OHNE_FREIGABEDATUM: 1 << 8,
} as const;

export function localValidationFlag(datenart: string): number {
  return datenart === DATENART[2026] && !steuerjahrAbgeschlossen(2026)
    ? Flag.VALIDIERE_OHNE_FREIGABEDATUM
    : Flag.VALIDIERE;
}

// WHY: these codes blame a single package, everything else is a certificate or ERiC failure
const UNREADABLE_PACKAGE = new Set<number>([
  ERIC.ERIC_CRYPT_E_P7_READ,
  ERIC.ERIC_CRYPT_E_P7_DECODE,
  ERIC.ERIC_CRYPT_E_P7_RECIPIENT,
  ERIC.ERIC_CRYPT_E_DECRYPT,
]);

export class EricError extends Error {
  constructor(
    readonly code: number,
    readonly fn: string,
    detail?: string,
  ) {
    super(`${fn} -> ${codeName(code)} (${code})${detail ? `: ${detail}` : ""}`);
    this.name = "EricError";
  }
}

export interface VorgangResult {
  code: number;
  codeName: string;
  ok: boolean;
  /** Plausibilitaetspruefung als XML (Fehler/Hinweise), leer wenn fehlerfrei. */
  rueckgabe: string;
  /** Antwort des ELSTER-Servers, nur bei SENDE befuellt. */
  serverantwort: string;
  /** Telenummer aus <Erfolg>, falls vergeben. */
  telenummer?: string;
  /** Fehlgeschlagene Plausibilitaetspruefungen, feldgenau. */
  fehler: Meldung[];
  /** Hinweise (nur mit Flag.PRUEFE_HINWEISE). */
  hinweise: Meldung[];
  pdf?: Uint8Array;
}

export interface ServerAntwortMeldungen {
  code: number;
  transferticket: string;
  returncodeTH: string;
  fehlertextTH: string;
  ndhXml: string;
}

export interface CreateTHParams {
  xml: string;
  verfahren: string;
  datenart: string;
  vorgang: string;
  testmerker?: string;
  herstellerId: string;
  datenLieferant: string;
  versionClient: string;
  publicKey?: string;
}

export class Eric {
  #lib: ReturnType<typeof getLibrary>;
  #logCallback?: JSCallback;
  #initialisiert = false;
  #temporaryLogDir?: string;

  constructor(logPfad?: string, pluginPfad?: string) {
    if (logPfad === "") throw new TypeError("Log directory must not be empty");
    const libDir = resolveLibDir();
    this.#lib = getLibrary(libDir);
    const logDir = logPfad === undefined ? mkdtempSync(join(tmpdir(), "eric-")) : logPfad;
    this.#temporaryLogDir = logPfad === undefined ? logDir : undefined;
    try {
      const code = this.#lib.EricInitialisiere(toCString(pluginPfad ?? join(libDir, "plugins")), toCString(logDir));
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricInitialisiere");
      this.#initialisiert = true;
      // WHY: ERiC log messages can contain plaintext tax numbers.
      this.#logCallback = new JSCallback(() => {}, {
        args: [FFIType.cstring, FFIType.i32, FFIType.cstring, FFIType.ptr],
        returns: FFIType.void,
        threadsafe: false,
      });
      const callbackCode = this.#lib.EricRegistriereLogCallback(this.#logCallback.ptr, 0, null);
      if (callbackCode !== ERIC.ERIC_OK) throw new EricError(callbackCode, "EricRegistriereLogCallback");

      this.#setSetting("validieren.fehler_max", "1000");
      this.#setSetting("validieren.hinweise_max", "1000");
      if (process.env.ERIC_TEST_ID_ERLAUBT === "true") this.#setSetting("basis.test_id_erlaubt", "ja");
    } catch (error) {
      this.close();
      throw error;
    }
  }

  #withBuffer<T>(fn: (handle: Pointer) => T): T {
    const handle = this.#lib.EricRueckgabepufferErzeugen();
    if (typeof handle !== "number" || handle === 0)
      throw new Error("EricRueckgabepufferErzeugen lieferte keinen Pointer");
    try {
      return fn(handle);
    } finally {
      this.#lib.EricRueckgabepufferFreigeben(handle);
    }
  }

  #readBytes(handle: Pointer): Uint8Array {
    const inhalt = this.#lib.EricRueckgabepufferInhalt(handle);
    const laenge = this.#lib.EricRueckgabepufferLaenge(handle);
    // WHY: ERiC frees the buffer afterwards, so the bytes need their own copy
    return inhalt && laenge ? new Uint8Array(toArrayBuffer(inhalt, 0, laenge)).slice() : new Uint8Array();
  }

  #readBuffer(handle: Pointer): string {
    return new TextDecoder().decode(this.#readBytes(handle));
  }

  #withCertificate<T>(pfx: Uint8Array, pin: string, fn: (handle: number, pin: Buffer) => T): T {
    if (pfx.length === 0) throw new TypeError("PFX must not be empty");
    if (!PIN_PATTERN.test(pin)) throw new TypeError("PIN must be printable ASCII");
    const pinBuffer = toCString(pin);
    const handle = new Uint32Array(1);
    try {
      const code = this.#lib.EricZertifikatOeffnenAusBytes(ptr(handle), ptr(pfx), pfx.length, pinBuffer);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricZertifikatOeffnenAusBytes");
      try {
        return fn(handle[0]!, pinBuffer);
      } finally {
        this.#lib.EricCloseHandleToCertificate(handle[0]!);
      }
    } finally {
      pinBuffer.fill(0);
    }
  }

  #setSetting(name: string, value: string): void {
    const code = this.#lib.EricEinstellungSetzen(toCString(name), toCString(value));
    if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricEinstellungSetzen");
  }

  close(): void {
    try {
      if (!this.#initialisiert) return;
      this.#initialisiert = false;
      if (this.#logCallback) {
        this.#lib.EricRegistriereLogCallback(null, 0, null);
        this.#logCallback.close();
        this.#logCallback = undefined;
      }
      this.#lib.EricBeende();
    } finally {
      if (instanz === this) instanz = undefined;
      if (this.#temporaryLogDir) {
        rmSync(this.#temporaryLogDir, { recursive: true, force: true });
        this.#temporaryLogDir = undefined;
      }
    }
  }

  [Symbol.dispose]() {
    this.close();
  }

  /** Versions- und Plattforminfos als XML. */
  version(): string {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricVersion(buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricVersion");
      return this.#readBuffer(buf);
    });
  }

  /** Klartext zu einem Fehlercode. */
  fehlerText(code: number): string {
    return this.#withBuffer((buf) => {
      const rc = this.#lib.EricHoleFehlerText(code, buf);
      return rc === ERIC.ERIC_OK ? this.#readBuffer(buf) : codeName(code);
    });
  }

  bearbeiteVorgang(
    xml: string,
    datenartVersion: string,
    flags: number = Flag.VALIDIERE,
    options?: {
      druck?: { vorschau?: boolean; fussText?: string };
      crypto?: { pfx: Uint8Array; pin: string };
    },
  ): VorgangResult {
    let pdf: Uint8Array | undefined;
    let pdfCallback: JSCallback | undefined;
    try {
      let printParameters: Buffer | null = null;
      if (flags & Flag.DRUCKE) {
        const footText = options?.druck?.fussText === undefined ? undefined : toCString(options.druck.fussText);
        // INVARIANT: eric_druck_parameter_t v4 uses 48 bytes on the supported 64-bit platforms.
        const structSize = 48;
        printParameters = Buffer.alloc(structSize + (footText?.length ?? 0));
        printParameters.writeUInt32LE(4, 0);
        printParameters.writeUInt32LE(options?.druck?.vorschau === false ? 0 : 1, 4);
        if (footText) {
          footText.copy(printParameters, structSize);
          printParameters.writeBigUInt64LE(BigInt(ptr(printParameters, structSize)), 24);
        }
        pdfCallback = new JSCallback(
          (_identifier, buffer: Pointer | null, size: number) => {
            // WHY: ERiC only owns the PDF buffer until this callback returns.
            if (buffer && size > 0) pdf = new Uint8Array(toArrayBuffer(buffer, 0, size).slice(0));
            return 0;
          },
          {
            args: [FFIType.cstring, FFIType.ptr, FFIType.u32, FFIType.ptr],
            returns: FFIType.i32,
            threadsafe: false,
          },
        );
        if (!pdfCallback.ptr) throw new Error("ERiC PDF callback allocation failed");
        printParameters.writeBigUInt64LE(BigInt(pdfCallback.ptr), 32);
      }

      const vorgang = (cryptoParameters: Buffer | null): VorgangResult =>
        this.#withBuffer((rueckgabe) =>
          this.#withBuffer((serverantwort) => {
            const code = this.#lib.EricBearbeiteVorgang(
              toCString(xml),
              toCString(datenartVersion),
              flags,
              printParameters,
              cryptoParameters,
              rueckgabe,
              serverantwort,
            );
            const rueckgabeXml = this.#readBuffer(rueckgabe);
            const parsed = parseVorgangXml(rueckgabeXml);
            return {
              code,
              codeName: codeName(code),
              ok: code === ERIC.ERIC_OK,
              rueckgabe: rueckgabeXml,
              serverantwort: this.#readBuffer(serverantwort),
              ...(parsed.telenummer !== undefined ? { telenummer: parsed.telenummer } : {}),
              fehler: parsed.fehler,
              hinweise: parsed.hinweise,
              ...(pdf ? { pdf } : {}),
            };
          }),
        );

      if (!options?.crypto) return vorgang(null);
      return this.#withCertificate(options.crypto.pfx, options.crypto.pin, (handle, pin) => {
        // INVARIANT: eric_verschluesselungs_parameter_t v3 uses 16 bytes on the supported 64-bit platforms.
        const cryptoParameters = Buffer.alloc(16);
        cryptoParameters.writeUInt32LE(3, 0);
        cryptoParameters.writeUInt32LE(handle, 4);
        cryptoParameters.writeBigUInt64LE(BigInt(ptr(pin)), 8);
        return vorgang(cryptoParameters);
      });
    } finally {
      pdfCallback?.close();
    }
  }

  inspectCertificate(pfx: Uint8Array, pin: string): ZertifikatEigenschaften {
    return this.#withCertificate(pfx, pin, (handle, pinBuffer) =>
      this.#withBuffer((buf) => {
        const code = this.#lib.EricHoleZertifikatEigenschaften(handle, pinBuffer, buf);
        if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricHoleZertifikatEigenschaften");
        return parseZertifikatEigenschaften(this.#readBuffer(buf));
      }),
    );
  }

  dekodiereBelege(datenpakete: string[], { pfx, pin }: { pfx: Uint8Array; pin: string }): (string | null)[] {
    return this.#withCertificate(pfx, pin, (handle, pinBuffer) =>
      datenpakete.map((datenpaket) =>
        this.#withBuffer((buf) => {
          const code = this.#lib.EricDekodiereDaten(handle, pinBuffer, toCString(datenpaket), buf);
          if (UNREADABLE_PACKAGE.has(code)) return null;
          if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricDekodiereDaten");
          return decodeXmlBytes(this.#readBytes(buf));
        }),
      ),
    );
  }

  getErrormessagesFromXMLAnswer(serverantwort: string): ServerAntwortMeldungen {
    return this.#withBuffer((transferticket) =>
      this.#withBuffer((returncodeTH) =>
        this.#withBuffer((fehlertextTH) =>
          this.#withBuffer((ndhXml) => {
            // UPSTREAM: ERiC rejects server answers that contain line breaks.
            const code = this.#lib.EricGetErrormessagesFromXMLAnswer(
              toCString(serverantwort.replace(/[\r\n]/g, "")),
              transferticket,
              returncodeTH,
              fehlertextTH,
              ndhXml,
            );
            return {
              code,
              transferticket: this.#readBuffer(transferticket),
              returncodeTH: this.#readBuffer(returncodeTH),
              fehlertextTH: this.#readBuffer(fehlertextTH),
              ndhXml: this.#readBuffer(ndhXml),
            };
          }),
        ),
      ),
    );
  }

  /** Reine XML-Schemapruefung ohne Plausibilitaeten. */
  checkXML(xml: string, datenartVersion: string): { code: number; codeName: string; ok: boolean; fehlertext: string } {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricCheckXML(toCString(xml), toCString(datenartVersion), buf);
      return { code, codeName: codeName(code), ok: code === ERIC.ERIC_OK, fehlertext: this.#readBuffer(buf) };
    });
  }

  /** 11-stellige Steuer-Identifikationsnummer (IdNr). */
  pruefeIdNr(idNr: string): boolean {
    return this.#lib.EricPruefeIdentifikationsMerkmal(toCString(idNr)) === ERIC.ERIC_OK;
  }

  /** 13-stellige Steuernummer im ELSTER-Format. */
  pruefeSteuernummer(stNr: string): boolean {
    return this.#lib.EricPruefeSteuernummer(toCString(stNr)) === ERIC.ERIC_OK;
  }

  pruefeIBAN(iban: string): boolean {
    return this.#lib.EricPruefeIBAN(toCString(iban)) === ERIC.ERIC_OK;
  }

  pruefeBIC(bic: string): boolean {
    return this.#lib.EricPruefeBIC(toCString(bic)) === ERIC.ERIC_OK;
  }

  /**
   * Wandelt eine Steuernummer vom Bescheid-Format in das 13-stellige
   * ELSTER-Format, inklusive Gueltigkeitspruefung.
   * @param landesNr 2-stellig, erste zwei Stellen der Bundesfinanzamtsnummer
   * @param bufaNr   4-stellige Bundesfinanzamtsnummer
   */
  makeElsterSteuernummer(steuernummerBescheid: string, landesNr: string, bufaNr: string): string {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricMakeElsterStnr(
        toCString(steuernummerBescheid),
        toCString(landesNr),
        toCString(bufaNr),
        buf,
      );
      // WHY: buffer contains the plain-text tax number on failure
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricMakeElsterStnr");
      return this.#readBuffer(buf);
    });
  }

  pruefeBuFaNummer(bufa: string): boolean {
    return this.#lib.EricPruefeBuFaNummer(toCString(bufa)) === ERIC.ERIC_OK;
  }

  createTH(params: CreateTHParams): string {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricCreateTH(
        toCString(params.xml),
        toCString(params.verfahren),
        toCString(params.datenart),
        toCString(params.vorgang),
        params.testmerker === undefined ? null : toCString(params.testmerker),
        toCString(params.herstellerId),
        toCString(params.datenLieferant),
        toCString(params.versionClient),
        params.publicKey === undefined ? null : toCString(params.publicKey),
        buf,
      );
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricCreateTH");
      return this.#readBuffer(buf);
    });
  }

  finanzamtLandNummern(): ReturnType<typeof parseFinanzamtLandNummern> {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricHoleFinanzamtLandNummern(buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricHoleFinanzamtLandNummern");
      return parseFinanzamtLandNummern(this.#readBuffer(buf));
    });
  }

  finanzaemter(landNr: string): ReturnType<typeof parseFinanzaemter> {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricHoleFinanzaemter(toCString(landNr), buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricHoleFinanzaemter");
      return parseFinanzaemter(this.#readBuffer(buf));
    });
  }

  auswahlListen(datenartVersion: string, feldkennung: string): string {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricGetAuswahlListen(toCString(datenartVersion), toCString(feldkennung), buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricGetAuswahlListen");
      return this.#readBuffer(buf);
    });
  }

  /** Testfinanzaemter als XML (nur mit Testmerker nutzbar). */
  testFinanzaemter(): string {
    return this.#withBuffer((buf) => {
      const code = this.#lib.EricHoleTestfinanzaemter(buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricHoleTestfinanzaemter");
      return this.#readBuffer(buf);
    });
  }
}

let instanz: Eric | undefined;

export function getEric(logPfad?: string): Eric {
  instanz ??= new Eric(logPfad);
  return instanz;
}

export function isEricInitialized(): boolean {
  return instanz !== undefined;
}

export function closeEric(): void {
  instanz?.close();
}
