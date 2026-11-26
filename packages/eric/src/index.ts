import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lib, resolveLibDir, type Pointer } from "./ffi";
import { ERIC, codeName } from "./codes";
import { toCString } from "./cstring";
import { parseVorgangXml, type Meldung } from "./parse";

export { ERIC, codeName, parseVorgangXml };
export type { Meldung };

/** Bearbeitungsflags aus include/eric_types.h (eric_bearbeitung_flag_t). */
export const Flag = {
  VALIDIERE: 1 << 1,
  SENDE: 1 << 2,
  DRUCKE: 1 << 5,
  PRUEFE_HINWEISE: 1 << 7,
  VALIDIERE_OHNE_FREIGABEDATUM: 1 << 8,
} as const;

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

/** Legt einen Rueckgabepuffer an, uebergibt ihn an fn und gibt ihn garantiert wieder frei. */
function withBuffer<T>(fn: (handle: Pointer) => T): T {
  const handle = lib.EricRueckgabepufferErzeugen();
  if (typeof handle !== "number" || handle === 0)
    throw new Error("EricRueckgabepufferErzeugen lieferte keinen Pointer");
  try {
    return fn(handle);
  } finally {
    lib.EricRueckgabepufferFreigeben(handle);
  }
}

function readBuffer(handle: Pointer): string {
  return lib.EricRueckgabepufferInhalt(handle)?.toString() ?? "";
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
}

export class Eric {
  #initialisiert = false;
  #temporaryLogDir?: string;

  constructor(logPfad?: string, pluginPfad = join(resolveLibDir(), "plugins")) {
    if (logPfad === "") throw new TypeError("Log directory must not be empty");
    const logDir = logPfad === undefined ? mkdtempSync(join(tmpdir(), "eric-")) : logPfad;
    this.#temporaryLogDir = logPfad === undefined ? logDir : undefined;
    try {
      const code = lib.EricInitialisiere(toCString(pluginPfad), toCString(logDir));
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricInitialisiere");
      this.#initialisiert = true;
    } catch (error) {
      if (this.#temporaryLogDir) rmSync(this.#temporaryLogDir, { recursive: true, force: true });
      throw error;
    }
  }

  /** Muss am Ende aufgerufen werden. Idempotent. */
  close(): void {
    if (!this.#initialisiert) return;
    this.#initialisiert = false;
    lib.EricBeende();
    if (instanz === this) instanz = undefined;
    if (this.#temporaryLogDir) rmSync(this.#temporaryLogDir, { recursive: true, force: true });
  }

  [Symbol.dispose]() {
    this.close();
  }

  /** Versions- und Plattforminfos als XML. */
  version(): string {
    return withBuffer((buf) => {
      const code = lib.EricVersion(buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricVersion");
      return readBuffer(buf);
    });
  }

  /** Klartext zu einem Fehlercode. */
  fehlerText(code: number): string {
    return withBuffer((buf) => {
      const rc = lib.EricHoleFehlerText(code, buf);
      return rc === ERIC.ERIC_OK ? readBuffer(buf) : codeName(code);
    });
  }

  /**
   * Zentrale Funktion: validiert, sendet und/oder druckt einen Datensatz.
   * Druck- und Verschluesselungsparameter sind vorerst nicht angebunden (NULL),
   * damit reichen VALIDIERE und PRUEFE_HINWEISE.
   */
  bearbeiteVorgang(xml: string, datenartVersion: string, flags: number = Flag.VALIDIERE): VorgangResult {
    return withBuffer((rueckgabe) =>
      withBuffer((serverantwort) => {
        const code = lib.EricBearbeiteVorgang(
          toCString(xml),
          toCString(datenartVersion),
          flags,
          null,
          null,
          rueckgabe,
          serverantwort,
        );
        const rueckgabeXml = readBuffer(rueckgabe);
        const parsed = parseVorgangXml(rueckgabeXml);
        return {
          code,
          codeName: codeName(code),
          ok: code === ERIC.ERIC_OK,
          rueckgabe: rueckgabeXml,
          serverantwort: readBuffer(serverantwort),
          ...(parsed.telenummer !== undefined ? { telenummer: parsed.telenummer } : {}),
          fehler: parsed.fehler,
          hinweise: parsed.hinweise,
        };
      }),
    );
  }

  /** Reine XML-Schemapruefung ohne Plausibilitaeten. */
  checkXML(xml: string, datenartVersion: string): { code: number; codeName: string; ok: boolean; fehlertext: string } {
    return withBuffer((buf) => {
      const code = lib.EricCheckXML(toCString(xml), toCString(datenartVersion), buf);
      return { code, codeName: codeName(code), ok: code === ERIC.ERIC_OK, fehlertext: readBuffer(buf) };
    });
  }

  /** 11-stellige Steuer-Identifikationsnummer (IdNr). */
  pruefeIdNr(idNr: string): boolean {
    return lib.EricPruefeIdentifikationsMerkmal(toCString(idNr)) === ERIC.ERIC_OK;
  }

  /** 13-stellige Steuernummer im ELSTER-Format. */
  pruefeSteuernummer(stNr: string): boolean {
    return lib.EricPruefeSteuernummer(toCString(stNr)) === ERIC.ERIC_OK;
  }

  pruefeIBAN(iban: string): boolean {
    return lib.EricPruefeIBAN(toCString(iban)) === ERIC.ERIC_OK;
  }

  pruefeBIC(bic: string): boolean {
    return lib.EricPruefeBIC(toCString(bic)) === ERIC.ERIC_OK;
  }

  /**
   * Wandelt eine Steuernummer vom Bescheid-Format in das 13-stellige
   * ELSTER-Format, inklusive Gueltigkeitspruefung.
   * @param landesNr 2-stellig, erste zwei Stellen der Bundesfinanzamtsnummer
   * @param bufaNr   4-stellige Bundesfinanzamtsnummer
   */
  makeElsterSteuernummer(steuernummerBescheid: string, landesNr: string, bufaNr: string): string {
    return withBuffer((buf) => {
      const code = lib.EricMakeElsterStnr(toCString(steuernummerBescheid), toCString(landesNr), toCString(bufaNr), buf);
      // WHY: buffer contains the plain-text tax number on failure
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricMakeElsterStnr");
      return readBuffer(buf);
    });
  }

  /** Testfinanzaemter als XML (nur mit Testmerker nutzbar). */
  testFinanzaemter(): string {
    return withBuffer((buf) => {
      const code = lib.EricHoleTestfinanzaemter(buf);
      if (code !== ERIC.ERIC_OK) throw new EricError(code, "EricHoleTestfinanzaemter");
      return readBuffer(buf);
    });
  }
}

// ---------------------------------------------------------------------------
// Singleton
//
// EricInitialisiere laesst sich pro Prozess nur einmal aufrufen, ein zweiter
// Aufruf liefert ERIC_GLOBAL_MEHRFACHE_INITIALISIERUNG. Ausserdem blockieren
// die FFI-Aufrufe den Event-Loop (~50-70ms je Validierung). Deshalb: eine
// Instanz je Prozess, und im Backend ein eigener Service statt Inline-Aufruf.
// ---------------------------------------------------------------------------

let instanz: Eric | undefined;

export function getEric(logPfad?: string): Eric {
  instanz ??= new Eric(logPfad);
  return instanz;
}

export function closeEric(): void {
  instanz?.close();
  instanz = undefined;
}
