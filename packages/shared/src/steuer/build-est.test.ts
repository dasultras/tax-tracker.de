import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import type { Profile } from "../contracts/profile";
import { defaultAngaben } from "../contracts/tax-year";
import { berechne, type TaxEntry } from "./berechne";
import { buildEst } from "./build-est";
import { kalenderTage, kalenderSumme } from "./kalender";
import { supportedTaxYearSchema, type SupportedTaxYear } from "./jahreswerte";

const profile: Profile = {
  person: { idnr: "86095742719", name: "Muster & Sohn", vorname: "Alex", geburtsdatum: "1990-01-21" },
  adressen: [{ id: "home", strasse: "Hauptstraße", hausnr: "6", plz: "46535", ort: "Sehr langer Wohnortname" }],
  bufa: "5101",
  bank: { iban: "DE91100000000123456789", keine: false },
  religion: [
    { ab: "1990-01-01", code: "03" },
    { ab: "2024-03-15", code: "11" },
  ],
  staetten: [{ id: "office", label: "Büro", strasse: "Bürostraße", plz: "46537", ort: "Hiesfeld", von: "2020-01-01" }],
};
const angaben = { ...defaultAngaben, beruf: "Entwicklung" };
const meta = { titel: "Fahrt <A> & \"B\" 'C'", herkunft: "nutzer", via: "test" } as const;
const ticket = "ff00ff00ff00ff00ff00ff00ff00ff00";

function fixture(jahr: SupportedTaxYear, taxProfile = profile) {
  const expense = {
    ...meta,
    id: "cost-a",
    kind: "n.sonstige",
    payload: { betrag_cent: 149, art: "sonstige" },
  } as const;
  const rows = [
    {
      ...meta,
      id: "commute",
      kind: "n.wege",
      payload: {
        staette_id: "office",
        wohnort_id: "home",
        km: 23,
        km_pkw: 23,
        km_sammel: 0,
        km_oepnv: 0,
        ziel: 2,
      },
    },
    {
      ...meta,
      id: "meal",
      kind: "n.verpflegung",
      payload: { tage_8h: 1, tage_anab: 0, tage_24h: 0, erstattung_cent: 399 },
    },
    {
      ...meta,
      id: "wages",
      kind: "lstb",
      payload: {
        arbeitgeber_label: "AG",
        steuerklasse: 1,
        brutto_cent: 2_500_001,
        lohnsteuer_cent: 251_023,
        kist_cent: 20_104,
        soli_cent: 0,
        rv_an_cent: 0,
        rv_ag_cent: 0,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    },
    expense,
    { ...expense, id: "cost-b" },
  ] satisfies TaxEntry[];
  return berechne(jahr, taxProfile, { angaben }, rows, [], pendelKalender(jahr)).eingaben;
}

const keinKalender = { fahrten: {}, strecken: [], homeofficeTage: 0 };
const pendelKalender = (jahr: number) => ({
  strecken: [{ staette_id: "office", wohnort_id: "home", von: `${jahr}-01-01`, bis: `${jahr}-06-30`, tage: 65 }],
  fahrten: { office: { von: `${jahr}-01-01`, bis: `${jahr}-06-30`, tage: 65 } },
  homeofficeTage: 0,
});

const hashes: Record<SupportedTaxYear, string> = {
  2022: "cdd9ba6a216b0f9c910ae8a3276c1c124bc5b66258ed617f01b0283d6d4d987d",
  2023: "f64273251ea78c621924e172ff67a3880b2943ba3612116215ab1b9e6bc37519",
  2024: "0adbc62782a5092ca009b1fe3210c03c4121ef012f3c8ba483312b4412428c72",
  2025: "b8b1cbe081a78396bb5e791ec84bb7ef9f051123324c22e034f5f7604f15798a",
  2026: "d67c8be42add070c523a7cdae891347fd6ffe2b6b247e187eface0db4fba3856",
};

for (const jahr of supportedTaxYearSchema.values) {
  test(`requests assessment data with the sending certificate for ESt ${jahr}`, () => {
    const { xml } = buildEst(jahr, fixture(jahr), ticket, "sende", "12345");
    expect(xml.match(/<Rueckuebermittlung>.*?<\/Rueckuebermittlung>/g)).toEqual([
      "<Rueckuebermittlung><Bescheid>1</Bescheid><ArtRueckuebermittlung>INTERNET</ArtRueckuebermittlung></Rueckuebermittlung>",
    ]);
  });

  test(`builds the ESt ${jahr} XML snapshot and resolves full and fallback paths`, () => {
    const eingaben = fixture(jahr);
    const { xml, trace } = buildEst(jahr, eingaben, ticket, "validiere");
    expect(buildEst(jahr, eingaben, ticket, "validiere")).toEqual({ xml, trace });
    expect(xml).toContain(
      `<E10 version="${jahr}" xmlns="http://finkonsens.de/elster/elstererklaerung/est/e10/v${jahr}">`,
    );
    expect(xml).toContain(`<E0100602>${profile.adressen[0]!.ort.slice(0, jahr < 2024 ? 20 : 25)}</E0100602>`);
    expect(xml).toContain(`<AbsOrt>${profile.adressen[0]!.ort}</AbsOrt>`);
    expect(xml).toContain("<ID>86095742719</ID>");
    expect(xml).toContain("<OrdNrArt>O</OrdNrArt>");
    expect(xml).not.toContain("E0100081");
    expect(xml).not.toContain("<StNr>");
    expect(xml).not.toContain("<Testmerker>");
    expect(xml).toContain("<E0200204>25000,01</E0200204>");
    expect(xml).toContain("<E0200201>25000</E0200201>");
    expect(xml).toContain("<E0200301>2510,23</E0200301>");
    expect(xml).toContain("<E0108004>201,04</E0108004>");
    expect(xml).toContain("<E0107601>202</E0107601>");
    expect(xml).toContain("<E0204803>4</E0204803>");
    expect(xml).toContain("Fahrt &lt;A&gt; &amp; &quot;B&quot; &apos;C&apos;");
    expect(xml).toContain("<E0420501>1</E0420501><E0420601>2</E0420601>");
    expect(xml).toContain("<E0205108>3</E0205108>");
    expect(xml).not.toContain("<E0206303>");
    expect(xml.includes("<Sammelp>")).toBe(jahr === 2022);
    expect(xml.includes("<E0203003>2</E0203003>")).toBe(jahr !== 2022);
    expect(trace["/Vorsatz[1]/ID[1]"]).toEqual({ klasse: "B", ref: { profile: "person.idnr" }, label: "Steuer-ID" });
    expect(trace["/N[1]/Wk[1]/Weitere_Wk[1]/Sonst[2]/E0205406[1]"]).toMatchObject({
      klasse: "C",
      ref: { entryIds: ["cost-b"] },
    });
    expect(trace.E0205406).toMatchObject({ klasse: "C", ref: { entryIds: ["cost-a", "cost-b"] } });
    expect(trace[jahr === 2022 ? "E0203319" : "E0203501"]).toMatchObject({ klasse: "B", ref: { profile: "staetten" } });
    if (jahr === 2024) {
      expect(xml).not.toContain("E0100402");
      expect(xml).toContain("<E0101105>1</E0101105>");
      expect(xml).toContain("<E0100412>03</E0100412><E0100413>11</E0100413>");
    } else {
      expect(xml).toContain("<E0100402>");
      expect(xml).not.toContain("<Rel_Wechs>");
    }
    expect(createHash("sha256").update(xml).digest("hex")).toBe(hashes[jahr]);
  });
}

test("maps the only IBAN by country and sends the BIC only for foreign accounts", () => {
  const bank = { keine: false, iban: "AT611904300234573201", bic: "BKAUATWW" };
  const foreign = buildEst(2025, fixture(2025, { ...profile, bank }), ticket, "validiere");
  expect(foreign.xml).toContain(`<E0102603>${bank.iban}</E0102603>`);
  expect(foreign.xml).toContain(`<E0102201>${bank.bic}</E0102201>`);
  expect(foreign.xml).not.toContain("E0102102");
  expect(foreign.trace.E0102603).toMatchObject({ ref: { profile: "bank.iban" } });
  const domestic = buildEst(
    2025,
    fixture(2025, { ...profile, bank: { ...profile.bank, bic: bank.bic } }),
    ticket,
    "validiere",
  );
  expect(domestic.xml).toContain(`<E0102102>${profile.bank.iban}</E0102102>`);
  expect(domestic.xml).not.toMatch(/E0102603|E0102201/);
});

test("sets the test marker only in test send mode and supports a known tax number", () => {
  const eingaben = fixture(2025, { ...profile, bufa: "9181", stnr13: "9181081508155" });
  const { xml, trace } = buildEst(2025, eingaben, ticket, "sende_test", "12345");
  expect(xml).toContain("<Testmerker>700000004</Testmerker>");
  expect(xml).toContain("<HerstellerID>12345</HerstellerID>");
  expect(xml).toContain('<Empfaenger id="F">9181</Empfaenger>');
  expect(xml).toContain("<OrdNrArt>S</OrdNrArt>");
  expect(xml).toContain("<StNr>9181081508155</StNr>");
  expect(trace.StNr).toMatchObject({ klasse: "B", ref: { profile: "stnr13" } });
  expect(buildEst(2025, eingaben, ticket, "sende", "12345").xml).not.toContain("<Testmerker>");
});

test("uses the local test manufacturer ID only for validation", () => {
  const eingaben = fixture(2025);
  expect(buildEst(2025, eingaben, ticket, "validiere").xml).toContain("<HerstellerID>99999</HerstellerID>");
  expect(buildEst(2025, eingaben, ticket, "validiere", "12345").xml).toContain("<HerstellerID>12345</HerstellerID>");
  expect(() => buildEst(2025, eingaben, ticket, "validiere", "1234")).toThrow("Hersteller-ID");
  for (const mode of ["sende", "sende_test"] as const) {
    for (const herstellerId of [undefined, "", "1234", "123456", "<x/>", "99999", "74931"]) {
      expect(() => buildEst(2025, eingaben, ticket, mode, herstellerId)).toThrow("Hersteller-ID");
    }
  }
});

test("preserves sub-euro expenses and cent-to-euro sums without dropping Einz or Sum elements", () => {
  const smallExpenses = Array.from({ length: 10 }, (_, index) => ({
    ...meta,
    id: `small-${index}`,
    kind: "n.sonstige" as const,
    payload: { betrag_cent: 49, art: "sonstige" as const },
  }));
  const smallWage: TaxEntry<"lstb"> = {
    ...meta,
    id: "small-wage",
    kind: "lstb",
    payload: {
      arbeitgeber_label: "Mini",
      steuerklasse: 1,
      brutto_cent: 49,
      lohnsteuer_cent: 0,
      soli_cent: 0,
      kist_cent: 49,
      rv_an_cent: 0,
      rv_ag_cent: 0,
      kv_an_cent: 0,
      pv_an_cent: 0,
      av_an_cent: 0,
    },
  };
  const { eingaben } = berechne(2025, profile, { angaben }, [smallWage, ...smallExpenses], [], keinKalender);
  const { xml } = buildEst(2025, eingaben, ticket, "validiere");
  expect(xml).toContain("<E0204803>10</E0204803>");
  expect(xml).toContain("<E0108004>0,49</E0108004>");
  expect(xml).toContain("<E0107601>1</E0107601>");
  expect(xml).toContain("<E0200204>0,49</E0200204>");
  expect(xml).toContain("<E0200201>0</E0200201>");
});

test("writes only the professional share of the annual depreciation to Anlage N", () => {
  const desk: TaxEntry<"n.arbeitsmittel"> = {
    ...meta,
    id: "desk",
    kind: "n.arbeitsmittel",
    datum: "2024-07-01",
    payload: { betrag_cent: 120_000, ust_pct: 19, beruflicher_anteil_pct: 50, nutzungsdauer_jahre: 3 },
  };
  const { eingaben } = berechne(2025, profile, { angaben }, [], [desk], keinKalender);
  const { xml } = buildEst(2025, eingaben, ticket, "validiere");
  expect(xml).toContain("<E0204402>200</E0204402>");
  expect(xml).toContain("<E0204403>200</E0204403>");
});

test.each([99, 100])("preserves rounded Annex N totals and source IDs with %i items", (count) => {
  const rows = Array.from({ length: count }, (_, index) => ({
    ...meta,
    id: `cost-${index}`,
    titel: `Bewerbung ${index}`,
    kind: "n.sonstige" as const,
    payload: { betrag_cent: 149, art: "bewerbung" as const },
  }));
  const { eingaben } = berechne(2025, profile, { angaben }, rows, [], keinKalender);
  const { xml, trace } = buildEst(2025, eingaben, ticket, "validiere");
  expect(xml.match(/<E0205406>/g)).toHaveLength(count === 99 ? 99 : 1);
  expect(xml).toContain(`<E0204803>${count * 2}</E0204803>`);
  expect(trace.E0205406?.ref).toEqual({ entryIds: rows.map(({ id }) => id).toSorted((a, b) => a.localeCompare(b)) });
});

function kapSoFixture(jahr: SupportedTaxYear) {
  const rows = [
    {
      ...meta,
      id: "wages",
      kind: "lstb",
      payload: {
        arbeitgeber_label: "AG",
        steuerklasse: 1,
        brutto_cent: 2_500_000,
        lohnsteuer_cent: 250_000,
        kist_cent: 0,
        soli_cent: 0,
        rv_an_cent: 232_500,
        rv_ag_cent: 232_500,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    },
    {
      ...meta,
      id: "tr",
      kind: "kap.bescheinigung",
      payload: {
        institut_label: "Trade Republic",
        ertraege_cent: 123_456,
        aktien_gewinn_cent: 40_050,
        verlustbescheinigung_aktien_cent: 0,
        verlustbescheinigung_sonst_cent: 0,
        sparer_pb_cent: 80_000,
        kapest_cent: 10_864,
        soli_cent: 597,
        kist_cent: 0,
        ausl_st_angerechnet_cent: 1_234,
        ausl_st_offen_cent: 567,
      },
    },
    {
      ...meta,
      id: "bank",
      kind: "kap.bescheinigung",
      payload: {
        institut_label: "Sparkasse",
        ertraege_cent: 5_050,
        aktien_gewinn_cent: 0,
        verlustbescheinigung_aktien_cent: 12_345,
        verlustbescheinigung_sonst_cent: 2_050,
        sparer_pb_cent: 5_050,
        kapest_cent: 0,
        soli_cent: 0,
        kist_cent: 0,
      },
    },
    {
      ...meta,
      id: "revolut",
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
      ...meta,
      id: "refund",
      kind: "kap.ohne_abzug",
      payload: { quelle_label: "Finanzamt", inland: true, ertraege_cent: 1_299 },
    },
    {
      ...meta,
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
      ...meta,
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
    { ...meta, id: "stake", kind: "so.leistung", payload: { betrag_cent: 30_050, art: "staking", wk_cent: 1_000 } },
    { ...meta, id: "drop", kind: "so.leistung", payload: { betrag_cent: 4_000, art: "airdrop" } },
  ] satisfies TaxEntry[];
  const kap = { guenstiger: true, ueberpruefung: false };
  return berechne(jahr, profile, { angaben: { ...angaben, kap } }, rows, [], keinKalender).eingaben;
}

test("writes KAP after Anlage N with summed certificates, per-origin rounding and combined foreign taxes", () => {
  const { xml, trace } = buildEst(2025, kapSoFixture(2025), ticket, "validiere");
  expect(xml).toContain(
    "</N><KAP><Person>PersonA</Person><Ant><E1900401>1</E1900401></Ant><KapErt_inl_StAbz><Betr_lt_StBesch>" +
      "<E1900701>1285</E1900701><E1900901>400</E1900901><E1901201>21</E1901201><E1901301>124</E1901301>" +
      "</Betr_lt_StBesch></KapErt_inl_StAbz><Sp_PB><E1901401>850</E1901401><E1901402>0</E1901402></Sp_PB>" +
      "<KapErt_kein_inl_StAbz><E1901501>12</E1901501><E1901702>228</E1901702><E1901701>100</E1901701>" +
      "<E1901802>51</E1901802><E1901903>21</E1901903></KapErt_kein_inl_StAbz><St_Abz_Betr_Inl_u_Inv_Ert>" +
      "<E1904701>108,64</E1904701><E1904901>5,97</E1904901><E1905001>12,34</E1905001><E1905101>50,67</E1905101>" +
      "</St_Abz_Betr_Inl_u_Inv_Ert></KAP><SO>",
  );
  expect(xml).toContain("</Priv_VA_G></SO><VOR>");
  expect(trace["/KAP[1]/St_Abz_Betr_Inl_u_Inv_Ert[1]/E1905101[1]"]).toMatchObject({
    klasse: "C",
    ref: { entryIds: ["tr", "revolut"] },
  });
  expect(trace.E1900401).toMatchObject({ klasse: "C", ref: { angabe: "kap.guenstiger" } });

  const kapOhneAbzug = (
    [
      ["inl", true, 1_050],
      ["ausl", false, 60],
    ] as const
  ).map(([id, inland, cent]) => ({
    ...meta,
    id,
    kind: "kap.ohne_abzug" as const,
    payload: { quelle_label: id, inland, ertraege_cent: cent, aktien_gewinn_cent: cent },
  }));
  const split = buildEst(
    2025,
    { ...kapSoFixture(2025), kapBescheinigungen: [], kapOhneAbzug },
    ticket,
    "validiere",
  ).xml;
  expect(split).toContain(
    "<Sp_PB><E1901401>0</E1901401><E1901402>0</E1901402></Sp_PB><KapErt_kein_inl_StAbz><E1901501>10</E1901501>" +
      "<E1901702>0</E1901702><E1901701>10</E1901701></KapErt_kein_inl_StAbz></KAP>",
  );
});

test("writes Anlage SO with 2022 And_WG and Leist/Einz and 2023+ crypto blocks including losses", () => {
  const old = buildEst(2022, kapSoFixture(2022), ticket, "validiere").xml;
  expect(old).toContain(
    "<SO><Leist><Person>PersonA</Person><Einz><E0305103>Fahrt &lt;A&gt; &amp; &quot;B&quot; &apos;C&apos;</E0305103>" +
      "<E0305104>40</E0305104></Einz>",
  );
  expect(old).toContain(
    "<Sum><E0305101>340</E0305101><E0305201>10</E0305201><E0305301>330</E0305301></Sum></Leist><Priv_VA_G><And_WG>" +
      "<Person>PersonA</Person><Einz><E0307101>BTC (Binance)</E0307101><E0307201>28.02.2021</E0307201>" +
      "<E0307202>28.02.2022</E0307202><E0307401>5000</E0307401><E0307501>3000</E0307501><E0307601>12</E0307601>" +
      "<E0307701>1988</E0307701></Einz><Einz><E0307101>ETH (Trade Republic)</E0307101>",
  );
  expect(old).toContain("<E0307401>800</E0307401><E0307501>1200</E0307501><E0307701>-400</E0307701>");
  expect(old).not.toContain("Virt_Waehr");

  const { xml, trace } = buildEst(2023, kapSoFixture(2023), ticket, "validiere");
  expect(xml).toContain("<Leist><Person>PersonA</Person><Leist_virt_Waehr><E0301006>1</E0301006><Einz_virt_Waehr>");
  expect(xml).toContain(
    "<Priv_VA_G><Virt_Waehr><Person>PersonA</Person><E0304144>1</E0304144><Einz><E0304260>BTC (Binance)</E0304260>" +
      "<E0304309>28.02.2022</E0304309><E0304310>28.02.2023</E0304310><E0304403>5000</E0304403>",
  );
  expect(xml).toContain("<E0304703>-400</E0304703></Einz></Virt_Waehr></Priv_VA_G></SO>");
  expect(trace["/SO[1]/Priv_VA_G[1]/Virt_Waehr[1]/Einz[2]/E0304703[1]"]).toMatchObject({
    klasse: "C",
    ref: { entryIds: ["eth"] },
  });
});

test("omits dates on merged sale lines and zero Werbungskosten but keeps zero Einkünfte", () => {
  const sales = Array.from({ length: 100 }, (_, index) => ({
    ...meta,
    id: `s${String(index).padStart(3, "0")}`,
    kind: "so.veraeusserung" as const,
    payload: {
      asset: "BTC",
      plattform: "Binance",
      angeschafft_am: "2025-01-02",
      veraeussert_am: "2025-03-04",
      erloes_cent: 1_000,
      anschaffung_cent: 1_000,
      wk_cent: 0,
    },
  }));
  const reward = {
    ...meta,
    id: "even",
    kind: "so.leistung" as const,
    payload: { betrag_cent: 1_000, art: "lending" as const },
  };
  const { eingaben } = berechne(2025, profile, { angaben }, [...sales, reward], [], keinKalender);
  const { xml } = buildEst(2025, eingaben, ticket, "validiere");
  expect(xml).toContain(
    "<Einz><E0304260>BTC (Binance), 100 Veräußerungen</E0304260><E0304403>1000</E0304403><E0304506>1000</E0304506>" +
      "<E0304703>0</E0304703></Einz></Virt_Waehr>",
  );
  expect(xml).toContain("<Sum><E0305101>10</E0305101><E0305301>10</E0305301></Sum>");
  const even = buildEst(2025, { ...eingaben, soLeistungWk: 10 }, ticket, "validiere").xml;
  expect(even).toContain("<Sum><E0305101>10</E0305101><E0305201>10</E0305201><E0305301>0</E0305301></Sum>");

  const zeroIncome = berechne(
    2025,
    profile,
    { angaben },
    [{ ...meta, id: "zero-reward", kind: "so.leistung", payload: { betrag_cent: 0, art: "staking", wk_cent: 500 } }],
    [],
    keinKalender,
  );
  const zeroXml = buildEst(2025, zeroIncome.eingaben, ticket, "validiere").xml;
  expect(zeroXml).toContain(
    "<E0301121>0</E0301121></Einz_virt_Waehr></Leist_virt_Waehr><Sum><E0305101>0</E0305101><E0305201>5</E0305201><E0305301>-5</E0305301></Sum>",
  );

  const reviewZeroTax = berechne(
    2025,
    profile,
    {
      angaben: {
        ...angaben,
        kap: { guenstiger: false, ueberpruefung: true, sparer_pb_nicht_erklaert_cent: 50_000 },
      },
    },
    [
      {
        ...meta,
        id: "zero-tax",
        kind: "kap.bescheinigung",
        payload: {
          institut_label: "Bank",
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
    ],
    [],
    keinKalender,
  );
  const reviewXml = buildEst(2025, reviewZeroTax.eingaben, ticket, "validiere").xml;
  expect(reviewXml).toContain("<Sp_PB><E1901401>100</E1901401><E1901402>500</E1901402></Sp_PB>");
  expect(reviewXml).toContain("<E1904701>0,00</E1904701>");
  expect(reviewXml).toContain("<E1905101>-0,01</E1905101>");
});

test.each([...supportedTaxYearSchema.values])("maps SA, VOR, Lohnersatz, losses and Mob into %i XML", (jahr) => {
  const rows = [
    { ...meta, id: "kist", kind: "sa.kirchensteuer", payload: { betrag_cent: 550, richtung: "gezahlt" } },
    { ...meta, id: "refund", kind: "sa.kirchensteuer", payload: { betrag_cent: 230, richtung: "erstattet" } },
    { ...meta, id: "donation", kind: "sa.spende", payload: { betrag_cent: 8050, empfaenger_art: "gemeinnuetzig" } },
    { ...meta, id: "party", kind: "sa.spende", payload: { betrag_cent: 1500, empfaenger_art: "partei" } },
    {
      ...meta,
      id: "kv",
      kind: "vor.kv_meldung",
      payload: {
        kv_basis_cent: 85_000,
        ohne_krankengeld_cent: 60_000,
        pv_cent: 13_000,
        erstattet_cent: 1000,
        zuschuss_cent: 200,
        wahl_cent: 1500,
      },
    },
    { ...meta, id: "bu", kind: "vor.versicherung", payload: { betrag_cent: 1500, art: "bu" } },
    { ...meta, id: "benefit-1", kind: "est1a.lohnersatz", payload: { betrag_cent: 21_199, ausland: false } },
    { ...meta, id: "benefit-2", kind: "est1a.lohnersatz", payload: { betrag_cent: 21_199, ausland: false } },
    { ...meta, id: "benefit-foreign", kind: "est1a.lohnersatz", payload: { betrag_cent: 501, ausland: true } },
    { ...meta, id: "reward-loss", kind: "so.leistung", payload: { art: "staking", betrag_cent: 0, wk_cent: 5000 } },
    {
      ...meta,
      id: "sale-loss",
      kind: "so.veraeusserung",
      payload: {
        asset: "BTC",
        plattform: "Broker",
        angeschafft_am: `${jahr}-01-02`,
        veraeussert_am: `${jahr}-02-01`,
        erloes_cent: 1000,
        anschaffung_cent: 5000,
        wk_cent: 0,
      },
    },
  ] satisfies TaxEntry[];
  const base = fixture(jahr);
  const extraAngaben = {
    ...angaben,
    antraege: { verlustfeststellung: true },
    krypto_ausserhalb_frist_cent: 0,
    belege_nachgereicht: true,
    ergaenzend: "vertieft",
    ergaenzend_text: "Nachweis folgt",
    verlust: {
      vortrag_festgestellt: true,
      verzicht_ruecktrag_gesamt: true,
      verzicht_ruecktrag_so22: true,
      verzicht_ruecktrag_so23: true,
    },
  } as const;
  const { eingaben, fehler } = berechne(
    jahr,
    profile,
    { angaben: extraAngaben },
    [...base.lstb, ...base.wege, ...rows],
    [],
    pendelKalender(jahr),
  );
  expect(fehler).toEqual([]);
  const { xml, trace } = buildEst(jahr, eingaben, ticket, "validiere");
  const sumTag = jahr === 2022 ? "Sum" : "Sum_Best";
  expect(xml).toContain(`<${sumTag}><E0108105>81</E0108105></${sumTag}>`);
  expect(xml).toContain(`<${sumTag}><E0108701>15</E0108701></${sumTag}>`);
  expect(xml).toContain("<E0107601>207</E0107601></Sum></Gezahlt><Erstattet><E0107602>2</E0107602>");
  expect(xml).toContain("<E2001805>850</E2001805><E2002005>250</E2002005><E2002105>130</E2002105>");
  expect(xml).toContain("<E2002207>10</E2002207><E2002402>2</E2002402><E2002206>15</E2002206>");
  expect(xml).toContain("<E2001503>15</E2001503>");
  expect(xml).toContain("<E0104801>423</E0104801>");
  expect(xml).toContain("<E0103910>5</E0103910>");
  expect(xml).toContain("<E0100003>X</E0100003><E0100302>X</E0100302>");
  expect(xml).toContain("<E0100012>X</E0100012>");
  expect(xml).toContain(`<E0109814>${jahr >= 2025 ? 3 : 1}</E0109814><E0109815>Nachweis folgt</E0109815>`);
  expect(xml).toContain("<Vortrag><Person>PersonA</Person><E0190701>1</E0190701></Vortrag>");
  expect(xml).toContain("<Ruecktrag><E0190802>1</E0190802></Ruecktrag>");
  expect(xml).toContain("<Verl_Abz><E0301514>1</E0301514></Verl_Abz>");
  expect(xml).toContain("<Begr_V_Rue><Person>PersonA</Person><E0305209>1</E0305209></Begr_V_Rue>");
  expect(xml).toContain(
    "<Mob><Antr><E0420401>1</E0420401></Antr><Ang><Person>PersonA</Person><E0420501>1</E0420501><E0420601>2</E0420601>",
  );
  expect(trace[`/SA[1]/Zuw[1]/Sp_MB[1]/Foerd_st_beg_Zw_Inl[1]/${sumTag}[1]/E0108105[1]`]?.ref).toEqual({
    entryIds: ["donation"],
  });
  expect(trace.E0107601?.ref).toEqual({ entryIds: ["wages", "kist"] });
  expect(trace.E2002005?.ref).toEqual({ entryIds: ["kv"] });
  expect(trace.E0104801?.ref).toEqual({ entryIds: ["benefit-1", "benefit-2"] });
  expect(xml.includes("<E0305003>0</E0305003>")).toBe(jahr >= 2026);
  if (jahr === 2026) {
    expect(xml).toContain("<E0301516>50</E0301516>");
    expect(xml).toContain("<E0301518>50</E0301518>");
    expect(xml).toContain("<E0304507>Broker</E0304507>");
    expect(xml).toContain("<E0304606>10</E0304606><E0304704>50</E0304704>");
    expect(xml).not.toMatch(/E0301006|E0304144|E0304703|E0305301/);
  }
  expect(trace.E0305209?.ref).toEqual({ angabe: "verlust.verzicht_ruecktrag_so23" });

  const withoutLoss = berechne(jahr, profile, { angaben: extraAngaben }, [], [], keinKalender).eingaben;
  expect(buildEst(jahr, withoutLoss, ticket, "validiere").xml).not.toMatch(/E0301514|E0305209/);
});

test("separates union dues, professional associations and training reimbursements in 2026", () => {
  const { eingaben } = berechne(
    2026,
    profile,
    { angaben },
    [
      { ...meta, kind: "n.berufsverband", id: "union", payload: { gewerkschaft: true, betrag_cent: 12_000 } },
      { ...meta, kind: "n.berufsverband", id: "other", payload: { gewerkschaft: false, betrag_cent: 8_000 } },
      { ...meta, kind: "n.fortbildung", id: "course", payload: { betrag_cent: 15_000, zuschuss_cent: 5_000 } },
    ],
    [],
    keinKalender,
  );
  const { xml, trace } = buildEst(2026, eingaben, ticket, "validiere");
  expect(xml).toContain("<E0204002>80</E0204002>");
  expect(xml).toContain("<E0205519>120</E0205519>");
  expect(trace.E0205510?.ref).toEqual({ entryIds: ["union"] });
  expect(xml).toContain("<E0204808>150</E0204808>");
  expect(xml).toContain("<E0206305>50</E0206305>");
  expect(xml).toContain("<E0204812>100</E0204812>");
});

test("requires explicit proceeds outside the holding period only for 2026 crypto sales", () => {
  const sale: TaxEntry<"so.veraeusserung"> = {
    ...meta,
    id: "sale",
    kind: "so.veraeusserung",
    payload: {
      asset: "BTC",
      plattform: "Broker",
      angeschafft_am: "2026-01-02",
      veraeussert_am: "2026-02-01",
      erloes_cent: 5000,
      anschaffung_cent: 3000,
      wk_cent: 0,
    },
  };
  const missing = berechne(2026, profile, { angaben }, [sale], [], keinKalender);
  expect(missing.fehler).toMatchObject([{ ref: { angabe: "krypto_ausserhalb_frist_cent" } }]);
  expect(buildEst(2026, missing.eingaben, ticket, "validiere").xml).not.toContain("E0305003");
  const outside = berechne(
    2026,
    profile,
    { angaben: { ...angaben, krypto_ausserhalb_frist_cent: 12_399 } },
    [],
    [],
    keinKalender,
  );
  expect(outside.fehler).toEqual([]);
  expect(outside.vorschau.so.veraeusserungen.gewinnCent).toBe(0);
  expect(buildEst(2026, outside.eingaben, ticket, "validiere").xml).toContain("<E0305003>123</E0305003>");
});

function vorsorge(kv_an_cent: number, payload: TaxEntry<"vor.kv_meldung">["payload"]) {
  const { lstb } = fixture(2025);
  const rows: TaxEntry[] = [
    ...lstb.map((row) => ({ ...row, payload: { ...row.payload, kv_an_cent } })),
    { ...meta, id: "kv", kind: "vor.kv_meldung", payload },
  ];
  const { xml, trace } = buildEst(
    2025,
    berechne(2025, profile, { angaben }, rows, [], keinKalender).eingaben,
    ticket,
    "validiere",
  );
  return { block: /<Beitr_g_KV_PV_Inl>.*<\/Beitr_g_KV_PV_Inl>/.exec(xml)?.[0], trace };
}

test("writes health insurance refunds next to the payroll contributions if there are any", () => {
  const refund = { kv_basis_cent: 0, pv_cent: 0, erstattet_cent: 15_099 };

  const payroll = vorsorge(200_000, { ...refund, erstattet_mit_krankengeld_cent: 10_050 });
  expect(payroll.block).toBe(
    "<Beitr_g_KV_PV_Inl><Person>PersonA</Person><AN><E2001203>2000</E2001203><E2001605>150</E2001605><E2001705>50</E2001705></AN></Beitr_g_KV_PV_Inl>",
  );
  expect(payroll.trace.E2001605?.ref).toEqual({ entryIds: ["kv"] });
  expect(vorsorge(200_000, refund).block).toContain("<E2001605>150</E2001605><E2001705>150</E2001705></AN>");
  expect(vorsorge(200_000, { ...refund, erstattet_mit_krankengeld_cent: 15_099 }).block).toContain(
    "<E2001605>150</E2001605></AN>",
  );
  expect(
    vorsorge(0, { ...refund, kv_basis_cent: 100_000, pv_cent: 20_000, erstattet_mit_krankengeld_cent: 10_050 }).block,
  ).toBe(
    "<Beitr_g_KV_PV_Inl><Person>PersonA</Person><And_Pers><E2001805>1000</E2001805><E2002005>1000</E2002005><E2002105>200</E2002105><E2002207>150</E2002207><E2002302>100</E2002302></And_Pers></Beitr_g_KV_PV_Inl>",
  );
});

test("writes chronological Anlage N blocks for a move followed by a workplace change", () => {
  const office = profile.staetten[0]!;
  const staetten = [
    { ...office, bis: "2025-09-30" },
    { ...office, id: "new", von: "2025-10-01" },
  ];
  const wohnorte = [{ ...profile.adressen[0]!, id: "old", strasse: "Altweg", bis: "2025-06-30" }, ...profile.adressen];
  const rows: TaxEntry<"n.wege">[] = ["new", "office", "office"].map((staette_id, i) => ({
    ...meta,
    id: String(i),
    kind: "n.wege",
    payload: {
      staette_id,
      wohnort_id: i === 2 ? "old" : "home",
      km: 10 + i,
      km_pkw: 10 + i,
      km_sammel: 0,
      km_oepnv: 0,
    },
  }));
  const tage = kalenderTage(2025, {
    staetten,
    wohnorte,
    regeln: [],
    feiertage: new Set(),
    ausnahmen: rows.map(({ id, payload }, i) => ({
      id,
      art: "fahrt",
      staette_id: payload.staette_id,
      ab: ["2025-10-01", "2025-07-01", "2025-06-29"][i]!,
      bis: ["2025-10-03", "2025-07-01", "2025-06-30"][i]!,
    })),
  });
  const { eingaben } = berechne(
    2025,
    { ...profile, staetten, adressen: wohnorte },
    { angaben },
    rows,
    [],
    kalenderSumme(tage),
  );
  const { xml, trace } = buildEst(2025, eingaben, ticket, "validiere");
  expect(trace.AbsStr?.ref).toEqual({ profile: "adressen.1.strasse" });
  expect(trace.AbsPlz?.ref).toEqual({ profile: "adressen.1.plz" });
  expect(trace.E0100602?.ref).toEqual({ profile: "adressen.1.ort" });
  expect(xml).not.toContain("Altweg");
  expect(xml.match(/<Erste_Taetig>/g)).toHaveLength(3);
  expect([...xml.matchAll(/<E0203101>(.*?)<\/E0203101>/g)].map((m) => m[1])).toEqual([
    "29.06-30.06",
    "01.07-01.07",
    "01.10-03.10",
  ]);
});
