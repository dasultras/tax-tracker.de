/**
 * Parser fuer das Rueckgabe-XML von EricBearbeiteVorgang.
 * Bewusst regexbasiert: die Struktur ist flach und stabil, das spart eine
 * XML-Abhaengigkeit im Backend.
 */
import { decodeEntities, findNodes, findText, parseXml } from "@tax-tracker/shared/xml";

export interface Meldung {
  art: "fehler" | "hinweis";
  /** Ticket aus dem NutzdatenHeader, ordnet die Meldung dem Datensatz zu. */
  nutzdatenticket?: string;
  /** Pfad zum Feld, z.B. /ESt1A[1]/Allg[1]/A[1]/E0100401[1] */
  feldidentifikator?: string;
  /** Feldkennung ohne Pfad, z.B. E0100401 - der Anker fuer unser Datenmodell. */
  feldkennung?: string;
  mehrfachzeilenindex?: number;
  lfdNrVordruck?: number;
  /** Zeilennummer auf dem amtlichen Vordruck (z. B. "12" oder "26a") - direkt anzeigbar. */
  vordruckZeilennummer?: string;
  regelName?: string;
  /** Fachliche ID, z.B. datumFormatFalsch oder 101180001. */
  fehlerId?: string;
  text: string;
}

function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decodeEntities(m[1]!).trim() : undefined;
}

function num(block: string, name: string): number | undefined {
  const v = tag(block, name);
  return v === undefined ? undefined : Number(v);
}

/** Zieht E-Feldkennung aus einem Feldidentifikator-Pfad. */
function feldkennung(pfad?: string): string | undefined {
  return pfad?.match(/\/(E\d+)\[\d+\]$/)?.[1];
}

function bloecke(xml: string, element: string): string[] {
  return [...xml.matchAll(new RegExp(`<${element}>([\\s\\S]*?)</${element}>`, "g"))].map((m) => m[1]!);
}

function meldung(block: string, art: Meldung["art"]): Meldung {
  const pfad = tag(block, "Feldidentifikator");
  return {
    art,
    nutzdatenticket: tag(block, "Nutzdatenticket"),
    feldidentifikator: pfad,
    feldkennung: feldkennung(pfad),
    mehrfachzeilenindex: num(block, "Mehrfachzeilenindex"),
    lfdNrVordruck: num(block, "LfdNrVordruck"),
    vordruckZeilennummer: tag(block, "VordruckZeilennummer"),
    regelName: tag(block, "RegelName"),
    fehlerId: tag(block, "FachlicheFehlerId") ?? tag(block, "FachlicheHinweisId"),
    text: (tag(block, "Text") ?? "").replace(/\s+/g, " ").trim(),
  };
}

export interface VorgangXml {
  erfolg: boolean;
  telenummer?: string;
  fehler: Meldung[];
  hinweise: Meldung[];
}

export function parseVorgangXml(xml: string): VorgangXml {
  if (!xml) return { erfolg: false, fehler: [], hinweise: [] };
  const erfolgBlock = tag(xml, "Erfolg");
  const telenummer = erfolgBlock ? tag(erfolgBlock, "Telenummer") : undefined;
  return {
    erfolg: erfolgBlock !== undefined || /<Erfolg\s*\/>/.test(xml),
    ...(telenummer !== undefined ? { telenummer } : {}),
    fehler: bloecke(xml, "FehlerRegelpruefung").map((b) => meldung(b, "fehler")),
    hinweise: bloecke(xml, "Hinweis").map((b) => meldung(b, "hinweis")),
  };
}

export function parseFinanzamtLandNummern(xml: string): { landNr: string; name: string }[] {
  return bloecke(xml, "FinanzamtLand").flatMap((block) => {
    const landNr = tag(block, "FinanzamtLandNummer");
    const name = tag(block, "Name");
    return landNr && name ? [{ landNr, name }] : [];
  });
}

export function parseFinanzaemter(xml: string): { bufaNr: string; name: string }[] {
  return bloecke(xml, "Finanzamt").flatMap((block) => {
    const bufaNr = tag(block, "BuFaNummer");
    const name = tag(block, "Name");
    return bufaNr && name ? [{ bufaNr, name }] : [];
  });
}

export interface ZertifikatEigenschaften {
  tokenTyp?: string;
  registrierertyp?: string;
  test: boolean;
  /** Earliest GueltigBis across all certificate blocks, YYYYMMDDhhmmssZ. */
  validUntil?: string;
}

// INVARIANT: never extract Subjekt/CN, it is Class B data.
export function parseZertifikatEigenschaften(xml: string): ZertifikatEigenschaften {
  const tokenTyp = tag(xml, "TokenTyp");
  const registrierertyp = tag(xml, "Registrierertyp");
  const expiries = bloecke(xml, "GueltigBis").map((value) => value.trim());
  const validUntil =
    expiries.length && expiries.every((value) => /^\d{14}Z$/.test(value)) ? expiries.toSorted()[0] : undefined;
  return {
    ...(tokenTyp !== undefined ? { tokenTyp } : {}),
    ...(registrierertyp !== undefined ? { registrierertyp } : {}),
    test: tag(xml, "Testzertifikat") === "true",
    ...(validUntil !== undefined ? { validUntil } : {}),
  };
}

export interface BelegVerweis {
  id: string;
  belegart: string;
  hashwert: string;
}

const DATENABHOLUNG = "DatenTeil/Nutzdatenblock/Nutzdaten/Datenabholung";

export function parseBelegAnfrage(serverantwort: string): BelegVerweis[] {
  return findNodes(parseXml(serverantwort), `${DATENABHOLUNG}/Anfrage/Id`).flatMap(({ attributes }) => {
    const { id, belegart, hashwert } = attributes;
    return id && belegart && hashwert ? [{ id, belegart, hashwert }] : [];
  });
}

export function parseBelegAbholung(serverantwort: string): { id: string; datenpaket?: string }[] {
  return findNodes(parseXml(serverantwort), `${DATENABHOLUNG}/Abholung`).flatMap((abholung) => {
    const { id } = abholung.attributes;
    const datenpaket = findText(abholung, "Datenpaket")?.replace(/\s+/g, "");
    return id ? [{ id, ...(datenpaket ? { datenpaket } : {}) }] : [];
  });
}

// INVARIANT: only the numbers leave this function, the texts next to them can carry profile values.
export function parseReturncodes(serverantwort: string): string[] {
  if (!serverantwort) return [];
  const antwort = parseXml(serverantwort);
  return ["TransferHeader", "DatenTeil/Nutzdatenblock/NutzdatenHeader"]
    .flatMap((header) => findNodes(antwort, `${header}/RC/Rueckgabe/Code`))
    .filter(({ text }) => /^\d{1,9}$/.test(text) && Number(text) !== 0)
    .map(({ text }) => text.padStart(9, "0"));
}

export function decodeXmlBytes(bytes: Uint8Array): string | null {
  const declaration = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const encoding = /^<\?xml[^>]*\sencoding=["']([\w.-]+)["']/.exec(declaration)?.[1]?.toLowerCase() ?? "utf-8";
  if (encoding !== "utf-8" && encoding !== "iso-8859-15") return null;
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
