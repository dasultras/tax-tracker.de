import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { berechne, type TaxEntry } from "../../shared/src/steuer/berechne";
import { buildEst } from "../../shared/src/steuer/build-est";
import { DATENART } from "../../shared/src/steuer/jahreswerte";
import { ERIC, Eric, Flag } from "../src/index";

const sandbox = mkdtempSync(join(tmpdir(), "eric-build-est-"));
const cwd = process.cwd();
process.chdir(sandbox);
try {
  using eric = new Eric();
  const filesBefore = readdirSync(sandbox);
  for (const jahr of [2022, 2023, 2024, 2025] as const) {
    const metadata = { titel: "Muster & Partner", herkunft: "nutzer", via: "test" } as const;
    const device = {
      ...metadata,
      id: "equipment",
      kind: "n.arbeitsmittel",
      datum: `${jahr}-12-01`,
      payload: { betrag_cent: 80_700, ust_pct: 19, beruflicher_anteil_pct: 100 },
    } as const satisfies TaxEntry<"n.arbeitsmittel">;
    const entries = [
      {
        ...metadata,
        id: "income",
        kind: "lstb",
        payload: {
          arbeitgeber_label: "Muster",
          steuerklasse: 1,
          brutto_cent: 3_000_000,
          lohnsteuer_cent: 400_000,
          soli_cent: 0,
          kist_cent: 36_000,
          rv_an_cent: 279_000,
          rv_ag_cent: 279_000,
          kv_an_cent: 240_000,
          pv_an_cent: 45_000,
          av_an_cent: 36_000,
          ag_fahrt_stfrei_cent: 20_000,
          ag_fahrt_pausch_cent: 10_000,
          kv_zuschuss_24a_cent: 54_000,
          kv_zuschuss_24c_cent: 12_000,
        },
      },
      {
        ...metadata,
        id: "side-job",
        kind: "lstb",
        payload: {
          arbeitgeber_label: "Nebenjob",
          steuerklasse: 6,
          brutto_cent: 100_000,
          lohnsteuer_cent: 20_000,
          soli_cent: 100,
          kist_cent: 1800,
          rv_an_cent: 0,
          rv_ag_cent: 0,
          kv_an_cent: 0,
          pv_an_cent: 0,
          av_an_cent: 0,
        },
      },
      {
        ...metadata,
        id: "commute",
        kind: "n.wege",
        payload: {
          staette_id: "office",
          von: `${jahr}-01-01`,
          bis: `${jahr}-12-31`,
          tage: 100,
          km: 30,
          km_pkw: 30,
          km_sammel: 0,
          km_oepnv: 0,
        },
      },
      {
        ...metadata,
        id: "meeting-point",
        kind: "n.wege",
        payload: {
          staette_id: "office",
          von: `${jahr}-01-01`,
          bis: `${jahr}-12-31`,
          tage: 20,
          km: 15,
          km_pkw: 0,
          km_sammel: 5,
          km_oepnv: 10,
          oepnv_kosten_cent: 5000,
          ziel: 2,
        },
      },
      { ...metadata, id: "homeoffice", kind: "n.homeoffice", payload: { tage: 30 } },
      ...(jahr >= 2023
        ? [
            {
              ...metadata,
              id: "ho2",
              kind: "n.homeoffice",
              payload: { tage: 10, kein_anderer_arbeitsplatz: true },
            } as const,
          ]
        : []),
      device,
      { ...metadata, id: "study", kind: "n.fortbildung", payload: { betrag_cent: 575_00, zuschuss_cent: 12_00 } },
      {
        ...metadata,
        id: "trip",
        kind: "n.reise",
        payload: {
          tage: 2,
          km_gefahren: 300,
          fahrzeug: "pkw",
          uebernachtung_cent: 108_55,
          reisenebenkosten_cent: 14_46,
          erstattung_cent: 10_00,
        },
      },
      {
        ...metadata,
        id: "meals",
        kind: "n.verpflegung",
        payload: { tage_8h: 1, tage_anab: 2, tage_24h: 1, kuerzung_cent: 5_60, erstattung_cent: 3_00 },
      },
      { ...metadata, id: "union", kind: "n.berufsverband", payload: { betrag_cent: 12_400, gewerkschaft: true } },
      { ...metadata, id: "other", kind: "n.sonstige", payload: { betrag_cent: 1600, art: "kontofuehrung" } },
    ] satisfies TaxEntry[];
    const profile = {
      person: { idnr: "86095742719", name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01", titel: "Dr." },
      adresse: {
        strasse: "Musterstraße",
        hausnr: "1",
        hausnr_zusatz: "a",
        ergaenzung: "Hinterhaus",
        plz: "46535",
        ort: "Dinslaken",
      },
      bufa: "5101",
      telefon: "0206412345",
      bank:
        jahr === 2024
          ? { keine: false, iban: "CH9300762011623852957", bic: "POFICHBEXXX" }
          : { keine: false, iban: "DE91100000000123456789", bic: "MARKDEF1100" },
      fa_bisher_by_year: { [jahr]: "Oberhausen" },
      religion: [
        { ab: "1990-01-01", code: "03" },
        { ab: `${jahr}-06-15`, code: "11" },
      ],
      staetten: [{ id: "office", label: "Büro", strasse: "Beispielweg 2", plz: "46535", ort: "Dinslaken" }],
    };
    const { eingaben, fehler } = berechne(
      jahr,
      profile,
      {
        angaben: {
          beruf: "Ingenieur",
          antraege: { spar_zulage: true, kist_kap: true },
          elstam_freibetrag: false,
          ergaenzend: "vertieft",
          ergaenzend_text: "Ergänzender Text",
          belege_nachgereicht: true,
          kap: { guenstiger: false, ueberpruefung: false },
          verlust: {
            vortrag_festgestellt: false,
            verzicht_ruecktrag_gesamt: false,
            verzicht_ruecktrag_so22: false,
            verzicht_ruecktrag_so23: false,
          },
        },
      },
      entries,
      [device],
    );
    assert.deepEqual(fehler, []);
    const { xml } = buildEst(jahr, eingaben, "00000000000000000000000000000001", "validiere");
    const datenart = DATENART[jahr];
    const result = eric.bearbeiteVorgang(xml, datenart, Flag.VALIDIERE);
    assert.equal(result.code, ERIC.ERIC_OK, `${datenart}: ${result.codeName} ${result.rueckgabe}`);
    assert.deepEqual(result.fehler, []);
    const preview = eric.bearbeiteVorgang(xml, datenart, Flag.VALIDIERE | Flag.DRUCKE, { druck: { vorschau: true } });
    assert.equal(preview.code, ERIC.ERIC_OK, `${datenart}: ${preview.codeName} ${preview.rueckgabe}`);
    assert.equal(
      Buffer.from(preview.pdf ?? [])
        .subarray(0, 5)
        .toString(),
      "%PDF-",
    );
    assert.deepEqual(readdirSync(sandbox), filesBefore);
    console.log(`${datenart}: ERIC_OK, 0 Fehler, PDF im RAM`);
  }
} finally {
  process.chdir(cwd);
  rmSync(sandbox, { recursive: true, force: true });
}
