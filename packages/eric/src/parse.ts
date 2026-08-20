/**
 * Parser fuer das Rueckgabe-XML von EricBearbeiteVorgang.
 * Bewusst regexbasiert: die Struktur ist flach und stabil, das spart eine
 * XML-Abhaengigkeit im Backend.
 */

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
  /** Zeilennummer auf dem amtlichen Vordruck - direkt anzeigbar. */
  vordruckZeilennummer?: number;
  regelName?: string;
  /** Fachliche ID, z.B. datumFormatFalsch oder 101180001. */
  fehlerId?: string;
  text: string;
}

function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? m[1]!.trim() : undefined;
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
  return [...xml.matchAll(new RegExp(`<${element}>([\\s\\S]*?)</${element}>`, "g"))].map(
    (m) => m[1]!,
  );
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
    vordruckZeilennummer: num(block, "VordruckZeilennummer"),
    regelName: tag(block, "RegelName"),
    fehlerId: tag(block, "FachlicheFehlerId") ?? tag(block, "FachlicheHinweisId"),
    text: (tag(block, "Text") ?? "").replace(/\s+/g, " ").trim(),
  };
}

export interface VorgangXml {
  erfolg: boolean;
  fehler: Meldung[];
  hinweise: Meldung[];
}

export function parseVorgangXml(xml: string): VorgangXml {
  if (!xml) return { erfolg: false, fehler: [], hinweise: [] };
  return {
    erfolg: /<Erfolg\s*\/>|<Erfolg>/.test(xml),
    fehler: bloecke(xml, "FehlerRegelpruefung").map((b) => meldung(b, "fehler")),
    hinweise: bloecke(xml, "Hinweis").map((b) => meldung(b, "hinweis")),
  };
}
