import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EntrySchema, type Entry } from "../../shared/src/contracts/entry";
import { defaultAngaben } from "../../shared/src/contracts/tax-year";
import { berechne, type TaxEntry } from "../../shared/src/steuer/berechne";
import { buildEst } from "../../shared/src/steuer/build-est";
import { DATENART, supportedTaxYearSchema } from "../../shared/src/steuer/jahreswerte";
import { ERIC, Eric, Flag, localValidationFlag } from "../src/index";

const sandbox = mkdtempSync(join(tmpdir(), "eric-build-est-"));
const cwd = process.cwd();
process.chdir(sandbox);
try {
  using eric = new Eric();
  const filesBefore = readdirSync(sandbox);
  for (const jahr of supportedTaxYearSchema.values) {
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
          wohnort_id: "home",
          staette_id: "office",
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
          wohnort_id: "home",
          staette_id: "treffpunkt",
          km: 15,
          km_pkw: 0,
          km_sammel: 5,
          km_oepnv: 10,
          oepnv_kosten_cent: 5000,
          ziel: 2,
        },
      },
      {
        ...metadata,
        id: "homeoffice",
        kind: "n.homeoffice",
        payload: jahr >= 2023 ? { kein_anderer_arbeitsplatz: true } : {},
      },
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
      {
        ...metadata,
        id: "broker",
        kind: "kap.bescheinigung",
        payload: {
          institut_label: "Trade Republic",
          ertraege_cent: 123_456,
          aktien_gewinn_cent: 40_050,
          verlustbescheinigung_aktien_cent: 12_345,
          verlustbescheinigung_sonst_cent: 2_050,
          sparer_pb_cent: 80_000,
          kapest_cent: 10_864,
          soli_cent: 597,
          kist_cent: 977,
          ausl_st_angerechnet_cent: 1_234,
          ausl_st_offen_cent: 567,
        },
      },
      {
        ...metadata,
        id: "neobank",
        kind: "kap.ohne_abzug",
        payload: {
          quelle_label: "Revolut",
          inland: false,
          ertraege_cent: 30_075,
          aktien_gewinn_cent: 10_050,
          verlust_sonst_cent: 5_025,
          verlust_aktien_cent: 2_010,
          ausl_st_offen_cent: 4_500,
        },
      },
      {
        ...metadata,
        id: "refund-interest",
        kind: "kap.ohne_abzug",
        payload: { quelle_label: "Finanzamt", inland: true, ertraege_cent: 1_299 },
      },
      {
        ...metadata,
        id: "btc",
        kind: "so.veraeusserung",
        payload: {
          asset: "BTC",
          plattform: "Binance",
          angeschafft_am: `${jahr - 1}-02-28`,
          veraeussert_am: `${jahr}-02-28`,
          erloes_cent: 500_099,
          anschaffung_cent: 300_001,
          wk_cent: 1_250,
        },
      },
      {
        ...metadata,
        id: "eth",
        kind: "so.veraeusserung",
        payload: {
          asset: "ETH",
          plattform: "Trade Republic",
          angeschafft_am: `${jahr}-03-01`,
          veraeussert_am: `${jahr}-06-30`,
          erloes_cent: 80_000,
          anschaffung_cent: 120_000,
          wk_cent: 0,
        },
      },
      {
        ...metadata,
        id: "staking",
        kind: "so.leistung",
        payload: { betrag_cent: 30_050, art: "staking", wk_cent: 1_000 },
      },
      { ...metadata, id: "airdrop", kind: "so.leistung", payload: { betrag_cent: 4_000, art: "airdrop" } },
      { ...metadata, id: "kist-paid", kind: "sa.kirchensteuer", payload: { betrag_cent: 5000, richtung: "gezahlt" } },
      {
        ...metadata,
        id: "kist-refund",
        kind: "sa.kirchensteuer",
        payload: { betrag_cent: 2900, richtung: "erstattet" },
      },
      {
        ...metadata,
        id: "charity",
        kind: "sa.spende",
        payload: { betrag_cent: 12000, empfaenger_art: "gemeinnuetzig" },
      },
      { ...metadata, id: "party", kind: "sa.spende", payload: { betrag_cent: 8300, empfaenger_art: "partei" } },
      {
        ...metadata,
        id: "health-report",
        kind: "vor.kv_meldung",
        payload: {
          kv_basis_cent: 50000,
          ohne_krankengeld_cent: 40000,
          pv_cent: 6000,
          erstattet_cent: 2000,
          zuschuss_cent: 1000,
          wahl_cent: 1500,
        },
      },
      { ...metadata, id: "bu", kind: "vor.versicherung", payload: { betrag_cent: 35000, art: "bu" } },
      {
        ...metadata,
        id: "liability",
        kind: "vor.versicherung",
        payload: { betrag_cent: 5500, art: "unfall_haftpflicht_risiko" },
      },
      {
        ...metadata,
        id: "benefit-domestic",
        kind: "est1a.lohnersatz",
        payload: { betrag_cent: 60000, ausland: false },
      },
      { ...metadata, id: "benefit-foreign", kind: "est1a.lohnersatz", payload: { betrag_cent: 40000, ausland: true } },
    ] satisfies TaxEntry[];
    const profile = {
      person: { idnr: "86095742719", name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01", titel: "Dr." },
      adressen: [
        {
          id: "home",
          strasse: "Musterstraße",
          hausnr: "1",
          hausnr_zusatz: "a",
          ergaenzung: "Hinterhaus",
          plz: "46535",
          ort: "Dinslaken",
        },
      ],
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
      staetten: [
        { id: "office", label: "Büro", strasse: "Beispielweg 2", plz: "46535", ort: "Dinslaken", von: "2020-01-01" },
        {
          id: "treffpunkt",
          label: "Treffpunkt",
          strasse: "Hafenstraße 1",
          plz: "46535",
          ort: "Dinslaken",
          von: "2020-01-01",
        },
      ],
    };
    const ganzesJahr = { von: `${jahr}-01-01`, bis: `${jahr}-12-31` };
    const kalender = {
      fahrten: { office: { ...ganzesJahr, tage: 100 }, treffpunkt: { ...ganzesJahr, tage: 20 } },
      strecken: [
        { wohnort_id: "home", staette_id: "office", ...ganzesJahr, tage: 100 },
        { wohnort_id: "home", staette_id: "treffpunkt", ...ganzesJahr, tage: 20 },
      ],
      homeofficeTage: jahr >= 2023 ? 40 : 30,
    };
    const keinKalender = { fahrten: {}, strecken: [], homeofficeTage: 0 };
    const angaben = {
      beruf: "Ingenieur",
      ...(jahr >= 2026 && { krypto_ausserhalb_frist_cent: 0 }),
      antraege: { spar_zulage: true, kist_kap: true },
      elstam_freibetrag: false,
      ergaenzend: "vertieft",
      ergaenzend_text: "Ergänzender Text",
      belege_nachgereicht: true,
      kap: { guenstiger: true, ueberpruefung: true },
      verlust: {
        vortrag_festgestellt: false,
        verzicht_ruecktrag_gesamt: false,
        verzicht_ruecktrag_so22: false,
        verzicht_ruecktrag_so23: false,
      },
    } as const;
    const { eingaben, fehler } = berechne(jahr, profile, { angaben }, entries, [device], kalender);
    assert.deepEqual(fehler, []);
    const ticket = "00000000000000000000000000000001";
    const { xml } = buildEst(jahr, eingaben, ticket, "validiere");
    const withTaxNumber = buildEst(
      jahr,
      { ...eingaben, profile: { ...profile, bufa: "9181", stnr13: "9181081508155" } },
      ticket,
      "validiere",
    );
    const datenart = DATENART[jahr];
    const validationFlag = localValidationFlag(datenart);
    for (const [ordNrArt, declaration] of [
      ["O", xml],
      ["S", withTaxNumber.xml],
    ] as const) {
      assert.ok(declaration.includes(`<OrdNrArt>${ordNrArt}</OrdNrArt>`));
      const schema = eric.checkXML(declaration, datenart);
      assert.ok(schema.ok, `${datenart} ${ordNrArt}: ${schema.fehlertext}`);
      const result = eric.bearbeiteVorgang(declaration, datenart, validationFlag | Flag.PRUEFE_HINWEISE);
      assert.deepEqual(result.fehler, []);
      assert.equal(result.code, ERIC.ERIC_GLOBAL_HINWEISE);
      assert.deepEqual(
        result.hinweise.map(({ fehlerId }) => fehlerId),
        ["101100168"],
      );
    }
    const preview = eric.bearbeiteVorgang(xml, datenart, validationFlag | Flag.DRUCKE, { druck: { vorschau: true } });
    assert.equal(preview.code, ERIC.ERIC_OK, `${datenart}: ${preview.codeName} ${preview.rueckgabe}`);
    assert.equal(
      Buffer.from(preview.pdf ?? [])
        .subarray(0, 5)
        .toString(),
      "%PDF-",
    );
    assert.match(xml, /<E1905101>50,67<\/E1905101>/);
    if (jahr >= 2026) {
      assert.match(xml, /<E0205519>124<\/E0205519>/);
      assert.match(xml, /<E0206305>12<\/E0206305>/);
      assert.match(xml, /<E0304704>4200<\/E0304704>/);
    } else assert.match(xml, /<E030(?:4703|7701)>-400<\/E030(?:4703|7701)>/);

    assert.match(xml, /<E2001805>500<\/E2001805><E2002005>100<\/E2002005>/);
    assert.match(xml, /<Rel_Wechs><Person>PersonA<\/Person><E0100410>03<\/E0100410>/);
    assert.match(xml, /<E0100415>03<\/E0100415><E0100416>11<\/E0100416>/);
    assert.doesNotMatch(xml, /<E0100402>/);
    assert.equal(xml.includes("<E0101105>1</E0101105>"), jahr >= 2024);
    assert.match(
      xml,
      /<Mob><Antr><E0420401>1<\/E0420401><\/Antr><Ang><Person>PersonA<\/Person><E0420501>1<\/E0420501><E0420601>2<\/E0420601>/,
    );

    if (jahr >= 2024) {
      for (const [before, after, code] of [
        ["03", "02", 2],
        ["11", "03", 3],
      ] as const) {
        const changedProfile = {
          ...profile,
          religion: [
            { ab: "1990-01-01", code: before },
            { ab: `${jahr}-07-01`, code: after },
          ],
        };
        const changed = berechne(jahr, changedProfile, { angaben }, entries, [device], kalender);
        assert.deepEqual(changed.fehler, []);
        const changeXml = buildEst(jahr, changed.eingaben, "00000000000000000000000000000005", "validiere").xml;
        assert.ok(changeXml.includes(`<E0101105>${code}</E0101105>`));
        const changeResult = eric.bearbeiteVorgang(changeXml, datenart, validationFlag);
        assert.equal(changeResult.code, ERIC.ERIC_OK, `${datenart} religion ${code}: ${changeResult.rueckgabe}`);
        assert.deepEqual(changeResult.fehler, []);
      }
    }

    const losses = [
      {
        ...metadata,
        id: "loss-certificate",
        kind: "kap.bescheinigung",
        payload: {
          institut_label: "Broker",
          ertraege_cent: 0,
          aktien_gewinn_cent: 0,
          verlustbescheinigung_aktien_cent: 50_000,
          verlustbescheinigung_sonst_cent: 10_000,
          sparer_pb_cent: 0,
          kapest_cent: 0,
          soli_cent: 0,
          kist_cent: 0,
        },
      },
      {
        ...metadata,
        id: "foreign-loss",
        kind: "kap.ohne_abzug",
        payload: {
          quelle_label: "IBKR",
          inland: false,
          ertraege_cent: 10_000,
          verlust_aktien_cent: 25_000,
          ausl_st_offen_cent: 1_500,
        },
      },
      ...Array.from({ length: 120 }, (_, index) => ({
        ...metadata,
        id: `sale-${String(index).padStart(3, "0")}`,
        kind: "so.veraeusserung" as const,
        payload: {
          asset: ["SOL", "ADA"][index % 2]!,
          plattform: "Kraken",
          angeschafft_am: `${jahr}-01-02`,
          veraeussert_am: `${jahr}-11-30`,
          erloes_cent: 10_000,
          anschaffung_cent: 19_550,
          wk_cent: 25,
        },
      })),
      ...Array.from({ length: 20 }, (_, index) => ({
        ...metadata,
        id: `reward-${String(index).padStart(2, "0")}`,
        kind: "so.leistung" as const,
        payload: { betrag_cent: 150, art: (["lending", "staking"] as const)[index % 2]!, wk_cent: 400 },
      })),
    ] satisfies TaxEntry[];
    const lossCase = berechne(
      jahr,
      profile,
      {
        angaben: {
          ...angaben,
          kap: { guenstiger: true, ueberpruefung: false },
          antraege: { ...angaben.antraege, verlustfeststellung: true },
          verlust: {
            vortrag_festgestellt: true,
            verzicht_ruecktrag_gesamt: true,
            verzicht_ruecktrag_so22: true,
            verzicht_ruecktrag_so23: true,
          },
        },
      },
      losses,
      [],
      keinKalender,
    );
    assert.deepEqual(lossCase.fehler, []);
    assert.ok(
      lossCase.vorschau.so.veraeusserungen.gewinnCent < 0 && lossCase.vorschau.so.leistungen.einkuenfteCent < 0,
    );
    const lossXml = buildEst(jahr, lossCase.eingaben, "00000000000000000000000000000002", "validiere").xml;
    assert.match(
      lossXml,
      /<E0190701>1<\/E0190701>.*<E0190802>1<\/E0190802>.*<E0301514>1<\/E0301514>.*<E0305209>1<\/E0305209>/,
    );
    const lossSchema = eric.checkXML(lossXml, datenart);
    assert.ok(lossSchema.ok, `${datenart} losses: ${lossSchema.fehlertext}`);
    const lossResult = eric.bearbeiteVorgang(lossXml, datenart, validationFlag);
    assert.equal(lossResult.code, ERIC.ERIC_OK, `${datenart} losses: ${lossResult.codeName} ${lossResult.rueckgabe}`);
    assert.deepEqual(lossResult.fehler, []);

    const edgeEntries = [
      {
        ...metadata,
        id: "zero-kapest-cert",
        kind: "kap.bescheinigung",
        payload: {
          institut_label: "Hausbank",
          ertraege_cent: 10_000,
          aktien_gewinn_cent: 0,
          verlustbescheinigung_aktien_cent: 0,
          verlustbescheinigung_sonst_cent: 0,
          sparer_pb_cent: 10_000,
          kapest_cent: 0,
          soli_cent: 0,
          kist_cent: 0,
          ausl_st_offen_cent: -1,
        },
      },
      {
        ...metadata,
        id: "zero-income-so-loss",
        kind: "so.leistung",
        payload: { betrag_cent: 0, art: "staking", wk_cent: 500 },
      },
      {
        ...metadata,
        id: "zero-gain-sale",
        kind: "so.veraeusserung",
        payload: {
          asset: "USDC",
          plattform: "Kraken",
          angeschafft_am: `${jahr}-02-01`,
          veraeussert_am: `${jahr}-03-01`,
          erloes_cent: 50,
          anschaffung_cent: 50,
          wk_cent: 0,
        },
      },
    ] satisfies TaxEntry[];
    const edgeCase = berechne(
      jahr,
      profile,
      {
        angaben: {
          ...angaben,
          kap: { guenstiger: false, ueberpruefung: true, sparer_pb_nicht_erklaert_cent: 50_000 },
        },
      },
      edgeEntries,
      [],
      keinKalender,
    );
    assert.deepEqual(edgeCase.fehler, []);
    const edgeResult = eric.bearbeiteVorgang(
      buildEst(jahr, edgeCase.eingaben, "00000000000000000000000000000003", "validiere").xml,
      datenart,
      validationFlag,
    );
    assert.equal(edgeResult.code, ERIC.ERIC_OK, `${datenart} edge: ${edgeResult.codeName} ${edgeResult.rueckgabe}`);
    assert.deepEqual(edgeResult.fehler, []);

    const undeclaredPbCase = berechne(
      jahr,
      profile,
      {
        angaben: {
          ...angaben,
          kap: { guenstiger: false, ueberpruefung: false, sparer_pb_nicht_erklaert_cent: 50_000 },
        },
      },
      [
        {
          ...metadata,
          id: "foreign-only",
          kind: "kap.ohne_abzug",
          payload: { quelle_label: "Revolut", inland: false, ertraege_cent: 20_000 },
        },
      ],
      [],
      keinKalender,
    );
    assert.deepEqual(undeclaredPbCase.fehler, []);
    const undeclaredPbResult = eric.bearbeiteVorgang(
      buildEst(jahr, undeclaredPbCase.eingaben, "00000000000000000000000000000004", "validiere").xml,
      datenart,
      validationFlag,
    );
    assert.equal(
      undeclaredPbResult.code,
      ERIC.ERIC_OK,
      `${datenart} line 17: ${undeclaredPbResult.codeName} ${undeclaredPbResult.rueckgabe}`,
    );
    assert.deepEqual(undeclaredPbResult.fehler, []);

    if (jahr >= 2026) {
      const outside = berechne(
        jahr,
        profile,
        {
          angaben: {
            ...angaben,
            krypto_ausserhalb_frist_cent: 123_400,
            kap: { guenstiger: false, ueberpruefung: false },
          },
        },
        [],
        [],
        keinKalender,
      );
      assert.deepEqual(outside.fehler, []);
      const outsideXml = buildEst(jahr, outside.eingaben, ticket, "validiere").xml;
      assert.ok(outsideXml.includes("<E0305003>1234</E0305003>"));
      const result = eric.bearbeiteVorgang(outsideXml, datenart, validationFlag);
      assert.deepEqual(result.fehler, []);
      assert.equal(result.code, ERIC.ERIC_OK);
    }

    const income = entries.find(({ id }) => id === "income")!;
    const refund = { kv_basis_cent: 0, pv_cent: 0, erstattet_cent: 15_000, erstattet_mit_krankengeld_cent: 10_000 };
    for (const [name, lohn, payload, expected] of [
      ["payroll", [income], refund, "<E2001605>150</E2001605><E2001705>50</E2001705></AN>"],
      [
        "self-paid",
        [],
        { ...refund, kv_basis_cent: 200_000, pv_cent: 30_000 },
        "<E2002207>150</E2002207><E2002302>100</E2002302></And_Pers>",
      ],
    ] as const) {
      const refundCase = berechne(
        jahr,
        profile,
        { angaben: { ...angaben, kap: { guenstiger: false, ueberpruefung: false } } },
        [...lohn, { ...metadata, id: "refund", kind: "vor.kv_meldung", payload }],
        [],
        keinKalender,
      );
      assert.deepEqual(refundCase.fehler, []);
      const refundXml = buildEst(jahr, refundCase.eingaben, "00000000000000000000000000000006", "validiere").xml;
      assert.ok(refundXml.includes(expected), `${datenart} ${name} refund`);
      const refundResult = eric.bearbeiteVorgang(refundXml, datenart, validationFlag);
      assert.equal(refundResult.code, ERIC.ERIC_OK, `${datenart} ${name} refund: ${refundResult.rueckgabe}`);
      assert.deepEqual(refundResult.fehler, []);
    }

    const minimal = {
      lstb: {
        arbeitgeber_label: "Beispiel",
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
      },
      "n.wege": { staette_id: "office", wohnort_id: "home", km: 15, km_pkw: 15, km_sammel: 0, km_oepnv: 0 },
      "n.homeoffice": {},
      "n.arbeitsmittel": device.payload,
      "n.berufsverband": { betrag_cent: 12_000, gewerkschaft: false },
      "n.fortbildung": { betrag_cent: 35_000 },
      "n.reise": { tage: 1, fahrtkosten_cent: 6_000 },
      "n.verpflegung": { tage_8h: 3, tage_anab: 0, tage_24h: 0 },
      "n.sonstige": { betrag_cent: 1_600, art: "kontofuehrung" },
      "kap.bescheinigung": {
        institut_label: "Bank",
        ertraege_cent: 120_000,
        aktien_gewinn_cent: 0,
        verlustbescheinigung_aktien_cent: 0,
        verlustbescheinigung_sonst_cent: 0,
        sparer_pb_cent: 80_000,
        kapest_cent: 10_000,
        soli_cent: 550,
        kist_cent: 0,
      },
      "kap.ohne_abzug": { quelle_label: "Bank", inland: false, ertraege_cent: 55_000 },
      "so.veraeusserung": {
        asset: "BTC",
        plattform: "Broker",
        angeschafft_am: `${jahr}-03-01`,
        veraeussert_am: `${jahr}-05-01`,
        erloes_cent: 180_000,
        anschaffung_cent: 40_000,
        wk_cent: 0,
      },
      "so.leistung": { betrag_cent: 40_000, art: "staking" },
      "sa.kirchensteuer": { betrag_cent: 18_000, richtung: "gezahlt" },
      "sa.spende": { betrag_cent: 5_000, empfaenger_art: "gemeinnuetzig" },
      "vor.kv_meldung": { kv_basis_cent: 120_000, pv_cent: 25_000 },
      "vor.versicherung": { betrag_cent: 8_000, art: "bu" },
      "est1a.lohnersatz": { betrag_cent: 80_000, ausland: false },
      offen: {},
    } satisfies { [E in Entry as E["kind"]]: E["payload"] };
    for (const [kind, payload] of Object.entries(minimal)) {
      const entry = {
        id: kind,
        ...EntrySchema.parse({
          ...metadata,
          kind,
          payload,
          ...(kind === "n.arbeitsmittel" && { datum: device.datum }),
        }),
      };
      const details = {
        ...defaultAngaben,
        beruf: angaben.beruf,
        kap: { guenstiger: kind === "kap.bescheinigung", ueberpruefung: false },
        ...(jahr >= 2026 && kind === "so.veraeusserung" && { krypto_ausserhalb_frist_cent: 0 }),
      };
      const single = berechne(
        jahr,
        profile,
        { angaben: details },
        [entry],
        entry.kind === "n.arbeitsmittel" ? [entry] : [],
        kind === "n.wege" || kind === "n.homeoffice" ? kalender : keinKalender,
      );
      const label = `${datenart} ${kind}`;
      assert.deepEqual(single.fehler, [], label);
      const declaration = buildEst(jahr, single.eingaben, ticket, "validiere");
      const result = eric.bearbeiteVorgang(declaration.xml, datenart, validationFlag);
      assert.deepEqual(
        result.fehler.map(({ fehlerId, feldkennung }) => [fehlerId, feldkennung]),
        [],
        label,
      );
      assert.equal(result.code, ERIC.ERIC_OK, label);
      if (jahr >= 2026 && kind === "n.fortbildung") {
        assert.match(declaration.xml, /<E0206305>0<\/E0206305>/);
        assert.deepEqual(declaration.trace.E0206305?.ref, { entryIds: [entry.id] });
      }
    }

    assert.deepEqual(readdirSync(sandbox), filesBefore);
    console.log(`${datenart}: ERIC_OK, 0 Fehler, PDF im RAM, ESt 1 A, N, KAP, SO, SA, VOR, Sonstiges und Mob`);
  }
} finally {
  process.chdir(cwd);
  rmSync(sandbox, { recursive: true, force: true });
}
