/**
 * Formale Einzelpruefungen ohne Vorgang - billig und ohne Zertifikat nutzbar.
 */
import { Eric } from "../src/index";

const logDir = process.env.ERIC_LOG_DIR ?? "/tmp/eric-log";
await Bun.$`mkdir -p ${logDir}`.quiet();

const eric = new Eric(logDir);
let fehler = 0;

function table(titel: string, zeilen: Array<[string, boolean, boolean]>) {
  console.log(`\n--- ${titel} ---`);
  for (const [wert, ist, erwartet] of zeilen) {
    if (ist !== erwartet) fehler++;
    console.log(`  ${ist === erwartet ? "  ok" : "FAIL"}  ${ist ? "gueltig  " : "ungueltig"}  ${wert}`);
  }
}

try {
  // Achtung: Test-IdNr (fuehrende 0, z.B. 07792563183 aus ESt_2020.xml) sind
  // absichtlich pruefziffern-ungueltig und werden nur im Testmerker-Kontext
  // akzeptiert. EricPruefeIdentifikationsMerkmal lehnt sie korrekt ab.
  table("Steuer-Identifikationsnummer (IdNr)", [
    ["86095742719", eric.pruefeIdNr("86095742719"), true],
    ["65929970489", eric.pruefeIdNr("65929970489"), true],
    ["86095742718", eric.pruefeIdNr("86095742718"), false], // Pruefziffer kaputt
    ["07792563183", eric.pruefeIdNr("07792563183"), false], // Test-IdNr aus ESt_2020.xml
    ["8609574271",  eric.pruefeIdNr("8609574271"),  false], // zu kurz
    ["",            eric.pruefeIdNr(""),            false],
  ]);

  table("Steuernummer (13-stellig, ELSTER-Format)", [
    ["9181081508155", eric.pruefeSteuernummer("9181081508155"), true],
    ["9181081508156", eric.pruefeSteuernummer("9181081508156"), false],
    ["181081508155",  eric.pruefeSteuernummer("181081508155"),  false],
  ]);

  table("IBAN", [
    ["DE91100000000123456789", eric.pruefeIBAN("DE91100000000123456789"), true],
    ["DE91100000000123456788", eric.pruefeIBAN("DE91100000000123456788"), false],
    ["XX91100000000123456789", eric.pruefeIBAN("XX91100000000123456789"), false],
  ]);

  table("BIC", [
    ["MARKDEF1100", eric.pruefeBIC("MARKDEF1100"), true],
    ["MARKDEF",     eric.pruefeBIC("MARKDEF"),     false],
  ]);

  console.log("\n--- Steuernummer Bescheid-Format -> ELSTER-Format ---");
  // landesNr = 2-stellig (erste zwei Stellen der Bundesfinanzamtsnummer)
  const faelle = [
    { stnr: "181/815/08155", land: "91", bufa: "9181", erwartet: "9181081508155" },
    { stnr: "181/815/08155", land: "9",  bufa: "9181", erwartet: null }, // Landesnr zu kurz
  ];
  for (const f of faelle) {
    let ist: string | null = null;
    try {
      ist = eric.makeElsterSteuernummer(f.stnr, f.land, f.bufa);
    } catch {
      ist = null;
    }
    if (ist !== f.erwartet) fehler++;
    console.log(
      `  ${ist === f.erwartet ? "  ok" : "FAIL"}  ${f.stnr} land=${f.land} bufa=${f.bufa} -> ${ist ?? "abgelehnt"}`,
    );
  }
} finally {
  eric.close();
}

console.log(fehler === 0 ? "\nAlle Pruefungen wie erwartet." : `\n${fehler} Abweichung(en).`);
process.exit(fehler === 0 ? 0 : 1);
