import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DATENART } from "../../shared/src/steuer/jahreswerte";
import { Eric, ERIC, Flag, localValidationFlag } from "../src/index";

const sandbox = mkdtempSync(join(tmpdir(), "eric-preview-"));
const originalCwd = process.cwd();
process.chdir(sandbox);

try {
  using eric = new Eric(sandbox);
  const filesBefore = readdirSync(sandbox, { recursive: true }).toSorted();
  for (const [year, datenartVersion] of Object.entries(DATENART)) {
    const datenTeil = `<DatenTeil>
      <Nutzdatenblock>
        <NutzdatenHeader version="11">
          <NutzdatenTicket>00000000000000000000000000000001</NutzdatenTicket>
          <Empfaenger id="F">5101</Empfaenger>
          <Hersteller>
            <ProduktName>Tax Tracker</ProduktName>
            <ProduktVersion>1.0</ProduktVersion>
          </Hersteller>
          <DatenLieferant>Testperson</DatenLieferant>
        </NutzdatenHeader>
        <Nutzdaten>
          <E10 xmlns="http://finkonsens.de/elster/elstererklaerung/est/e10/v${year}" version="${year}">
            <ESt1A>
              <Art_Erkl><E0100001>X</E0100001></Art_Erkl>
              <Allg>
                <A>
                  <E0100401>01.01.1990</E0100401>
                  <E0100201>Muster</E0100201>
                  <E0100301>Alex</E0100301>
                  <E0100402>11</E0100402>
                  <E0101104>Musterstraße</E0101104>
                  <E0101206>1</E0101206>
                  <E0100601>46535</E0100601>
                  <E0100602>Dinslaken</E0100602>
                </A>
                <BV><E0102002>X</E0102002></BV>
              </Allg>
            </ESt1A>
            <Vorsatz>
              <Unterfallart>10</Unterfallart>
              <Vorgang>01</Vorgang>
              <Zeitraum>${year}</Zeitraum>
              <AbsName>Testperson</AbsName>
              <AbsStr>Musterstraße 1</AbsStr>
              <AbsPlz>46535</AbsPlz>
              <AbsOrt>Dinslaken</AbsOrt>
              <Copyright>Tax Tracker</Copyright>
              <OrdNrArt>O</OrdNrArt>
              <Rueckuebermittlung><Bescheid>1</Bescheid><ArtRueckuebermittlung>INTERNET</ArtRueckuebermittlung></Rueckuebermittlung>
            </Vorsatz>
          </E10>
        </Nutzdaten>
      </Nutzdatenblock>
    </DatenTeil>`;
    const xml = eric.createTH({
      xml: datenTeil,
      verfahren: "ElsterErklaerung",
      datenart: "ESt",
      vorgang: "send-Auth",
      herstellerId: "99999",
      datenLieferant: "Testperson",
      versionClient: "1.0",
    });
    assert.match(xml, /<TransferHeader version="11">/);
    assert.ok(xml.includes(datenTeil));

    const flag = localValidationFlag(datenartVersion);
    if (flag === Flag.VALIDIERE_OHNE_FREIGABEDATUM) {
      const gated = eric.bearbeiteVorgang(xml, datenartVersion, Flag.VALIDIERE);
      assert.deepEqual(
        gated.fehler.map(({ fehlerId }) => fehlerId),
        ["109000009"],
      );
    }
    const validation = eric.bearbeiteVorgang(xml, datenartVersion, flag);
    assert.equal(validation.code, ERIC.ERIC_OK, `${datenartVersion}: ${validation.codeName} ${validation.rueckgabe}`);
    assert.equal(validation.pdf, undefined);

    const preview = eric.bearbeiteVorgang(xml, datenartVersion, flag | Flag.DRUCKE, {
      druck: { vorschau: true, fussText: "Tax Tracker" },
    });
    assert.equal(preview.code, ERIC.ERIC_OK, `${datenartVersion}: ${preview.codeName} ${preview.rueckgabe}`);
    assert.ok(preview.pdf, `${datenartVersion}: missing PDF`);
    assert.equal(Buffer.from(preview.pdf.subarray(0, 5)).toString(), "%PDF-");
    assert.deepEqual(readdirSync(sandbox, { recursive: true }).toSorted(), filesBefore);
    console.log(`${datenartVersion}: ERIC_OK, RAM PDF (${preview.pdf.length} bytes), no new files`);
  }

  const offices = eric.finanzaemter("51");
  assert.ok(offices.some(({ bufaNr, name }) => bufaNr === "5101" && name.includes("Dinslaken")));
  assert.equal(eric.pruefeBuFaNummer("5101"), true);
  assert.equal(eric.pruefeBuFaNummer("0000"), false);

  const landNumbers = eric.finanzamtLandNummern();
  for (const expected of ["51", "52", "53"]) {
    assert.ok(landNumbers.some(({ landNr, name }) => landNr === expected && name.includes("Nordrhein-Westfalen")));
  }

  const countries = eric.auswahlListen("ESt_2025", "E0101403");
  assert.match(countries, /<Feldkennung>E0101403<\/Feldkennung>/);
  assert.match(countries, /<ListenElement>Frankreich<\/ListenElement>/);
  console.log("Native transfer header, BuFa, Finanzamt and selection list checks passed.");
} finally {
  process.chdir(originalCwd);
  rmSync(sandbox, { recursive: true, force: true });
}
