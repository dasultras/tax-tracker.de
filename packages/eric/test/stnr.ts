/**
 * Prueft eine echte Steuernummer lokal gegen ERiC - ohne Datei-Spuren.
 *
 * - Die Nummer wird interaktiv abgefragt (nicht als Argument oder Env-Variable,
 *   damit sie nicht in der Shell-History landet).
 * - Die Ausgabe ist maskiert und kann gefahrlos geteilt werden.
 *
 * Aufruf: bun run --cwd packages/eric stnr
 */
import { codeName, Eric, EricError } from "../src/index";

const maskiere = (s: string) =>
  s.length <= 4 ? "*".repeat(s.length) : s.slice(0, 4) + "*".repeat(s.length - 5) + s.slice(-1);

try {
  using eric = new Eric();
  const eingabe = (prompt("Steuernummer laut Bescheid (z. B. 123/4567/8901) oder 13-stellig:") ?? "").trim();
  const ziffern = eingabe.replace(/\D/g, "");

  let elster: string;
  if (ziffern.length === 13) {
    elster = ziffern;
  } else {
    // NRW: Bundesfinanzamtsnummer = "5" + die ersten drei Ziffern (Finanzamtsnummer).
    const vorschlag = ziffern.length === 11 ? `5${ziffern.slice(0, 3)}` : "";
    const bufa =
      (prompt(`Bundesfinanzamtsnummer (4-stellig)${vorschlag ? ` [${vorschlag}]` : ""}:`) ?? "").trim() || vorschlag;
    const landesNr = bufa.slice(0, 2);
    elster = eric.makeElsterSteuernummer(eingabe, landesNr, bufa);
    console.log(`\nBuFa ${bufa}, Landesnummer ${landesNr}`);
  }

  const gueltig = eric.pruefeSteuernummer(elster);
  console.log(`ELSTER-Format: ${maskiere(elster)} (${elster.length} Stellen)`);
  console.log(gueltig ? "Ergebnis: gueltig" : "Ergebnis: UNGUELTIG");
  process.exitCode = gueltig ? 0 : 1;
} catch (error) {
  console.log(`Abgelehnt: ${error instanceof EricError ? codeName(error.code) : "unbekannter Fehler"}`);
  process.exitCode = 1;
}
