import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import type { Profile } from "../contracts/profile";
import type { YearAngaben } from "../contracts/tax-year";
import { berechne, type TaxEntry } from "./berechne";
import { buildEst } from "./build-est";
import type { SupportedTaxYear } from "./jahreswerte";

const profile: Profile = {
  person: { idnr: "86095742719", name: "Muster & Sohn", vorname: "Alex", geburtsdatum: "1990-01-21" },
  adresse: { strasse: "Hauptstraße", hausnr: "6", plz: "46535", ort: "Sehr langer Wohnortname" },
  bufa: "5101",
  bank: { iban: "DE91100000000123456789", keine: false },
  religion: [
    { ab: "1990-01-01", code: "03" },
    { ab: "2024-03-15", code: "11" },
  ],
  staetten: [{ id: "office", label: "Büro", strasse: "Bürostraße", plz: "46537", ort: "Hiesfeld" }],
};
const angaben: YearAngaben = {
  beruf: "Entwicklung",
  antraege: {},
  elstam_freibetrag: false,
  ergaenzend: "keine",
  belege_nachgereicht: false,
  kap: { guenstiger: false, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};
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
        von: `${jahr}-01-01`,
        bis: `${jahr}-06-30`,
        tage: 65,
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
  return berechne(jahr, taxProfile, { angaben }, rows, []).eingaben;
}

const hashes: Record<SupportedTaxYear, string> = {
  2022: "cc6b49c91d3b5d7fb492135ef0fa3bb9f7fa33deba13c9e4975359acd17005c4",
  2023: "2ba3907ededc630179b9d64ff531932b53c8df296f40ec7b94cb90f6fb73d6c8",
  2024: "37693f0e1e849d9ee9f7944edbe5325e3c412894cd4d97f83dab11333e12e383",
  2025: "8c1f380ca4976a17069505640aa0658463b057ab6157407b6ad6573a9555b8a8",
};

for (const jahr of [2022, 2023, 2024, 2025] as const) {
  test(`builds the ESt ${jahr} XML snapshot and resolves full and fallback paths`, () => {
    const eingaben = fixture(jahr);
    const { xml, trace } = buildEst(jahr, eingaben, ticket, "validiere");
    expect(buildEst(jahr, eingaben, ticket, "validiere")).toEqual({ xml, trace });
    expect(xml).toContain(
      `<E10 version="${jahr}" xmlns="http://finkonsens.de/elster/elstererklaerung/est/e10/v${jahr}">`,
    );
    expect(xml).toContain(`<E0100602>${profile.adresse.ort.slice(0, jahr < 2024 ? 20 : 25)}</E0100602>`);
    expect(xml).toContain(`<AbsOrt>${profile.adresse.ort}</AbsOrt>`);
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
    expect(trace["/Vorsatz[1]/ID[1]"]).toEqual({ klasse: "B", ref: { profile: "person.idnr" } });
    expect(trace["/N[1]/Wk[1]/Weitere_Wk[1]/Sonst[2]/E0205406[1]"]).toEqual({
      klasse: "C",
      ref: { entryIds: ["cost-b"] },
    });
    expect(trace.E0205406).toEqual({ klasse: "C", ref: { entryIds: ["cost-a", "cost-b"] } });
    expect(trace[jahr === 2022 ? "E0203319" : "E0203501"]).toEqual({ klasse: "B", ref: { profile: "staetten" } });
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

test("sets the test marker only in test send mode and supports a known tax number", () => {
  const eingaben = fixture(2025, { ...profile, bufa: "9181", stnr13: "9181081508155" });
  const { xml, trace } = buildEst(2025, eingaben, ticket, "sende_test");
  expect(xml).toContain("<Testmerker>700000004</Testmerker>");
  expect(xml).toContain('<Empfaenger id="F">9181</Empfaenger>');
  expect(xml).toContain("<OrdNrArt>S</OrdNrArt>");
  expect(xml).toContain("<StNr>9181081508155</StNr>");
  expect(trace.StNr).toEqual({ klasse: "B", ref: { profile: "stnr13" } });
  expect(buildEst(2025, eingaben, ticket, "sende").xml).not.toContain("<Testmerker>");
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
  const { eingaben } = berechne(2025, profile, { angaben }, [smallWage, ...smallExpenses], []);
  const { xml } = buildEst(2025, eingaben, ticket, "validiere");
  expect(xml).toContain("<E0204803>10</E0204803>");
  expect(xml).toContain("<E0108004>0,49</E0108004>");
  expect(xml).toContain("<E0107601>1</E0107601>");
  expect(xml).toContain("<E0200204>0,49</E0200204>");
  expect(xml).toContain("<E0200201>0</E0200201>");
});
