import {
  ERIC,
  Flag,
  parseBelegAbholung,
  parseBelegAnfrage,
  parseReturncodes,
  type Eric,
  type VorgangResult,
} from "@tax-tracker/eric";
import type {
  BelegAbrufRequest,
  BelegAbrufResponse,
  BelegFehler,
  BelegFreischaltungRequest,
  BelegFreischaltungResponse,
} from "@tax-tracker/shared/contracts/eric";
import { buildBelegAbholung, buildBelegAnfrage, buildBelegFreischaltung } from "@tax-tracker/shared/steuer/edaten";

type BelegEric = Pick<Eric, "bearbeiteVorgang" | "dekodiereBelege">;
type Zugang = { pfx: Uint8Array; pin: string };

const DATENART = "ElsterVaStDaten_32";
const KEINE_DATEN = "190015302";
const MAX_ABHOLUNGEN = 100;

const sende = (eric: BelegEric, xml: string, datenart: string, crypto: Zugang) =>
  eric.bearbeiteVorgang(xml, datenart, Flag.VALIDIERE | Flag.SENDE, { crypto });

const fehler = ({ code, serverantwort }: VorgangResult): BelegFehler => ({
  status: "fehler",
  code,
  returncodes: parseReturncodes(serverantwort),
});

export function schalteBelegeFrei(
  eric: BelegEric,
  { herstellerId, test }: BelegFreischaltungRequest,
  zugang: Zugang,
): BelegFreischaltungResponse {
  const antwort = sende(eric, buildBelegFreischaltung({ herstellerId, test }), "SpezRechtTeilnahme", zugang);
  return antwort.code === ERIC.ERIC_OK ? { status: "ok" } : fehler(antwort);
}

export function rufeBelegeAb(
  eric: BelegEric,
  { herstellerId, test, idnr, jahr }: BelegAbrufRequest,
  zugang: Zugang,
): BelegAbrufResponse {
  const anfrage = { herstellerId, test, idnr, jahr };
  const liste = sende(eric, buildBelegAnfrage(anfrage), DATENART, zugang);
  if (liste.code !== ERIC.ERIC_OK) {
    const abgelehnt = fehler(liste);
    return abgelehnt.returncodes.includes(KEINE_DATEN) ? { status: "ok", belege: [] } : abgelehnt;
  }

  const verweise = parseBelegAnfrage(liste.serverantwort);
  const belege = new Map<string, string | null>();
  for (let start = 0; start < verweise.length; start += MAX_ABHOLUNGEN) {
    const ids = verweise.slice(start, start + MAX_ABHOLUNGEN).map(({ id }) => id);
    const abholung = sende(eric, buildBelegAbholung({ ...anfrage, ids }), DATENART, zugang);
    const pakete = abholung.serverantwort
      ? parseBelegAbholung(abholung.serverantwort).flatMap(({ id, datenpaket }) =>
          datenpaket ? [{ id, datenpaket }] : [],
        )
      : [];
    if (abholung.code !== ERIC.ERIC_OK && !pakete.length) return fehler(abholung);
    const dekodiert = eric.dekodiereBelege(
      pakete.map(({ datenpaket }) => datenpaket),
      zugang,
    );
    for (const [index, { id }] of pakete.entries()) belege.set(id, dekodiert[index] ?? null);
  }
  return {
    status: "ok",
    belege: verweise.map(({ id, belegart }) => ({ id, belegart, xml: belege.get(id) ?? null })),
  };
}
