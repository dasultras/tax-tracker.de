import { z } from "zod";

export const SUPPORTED_TAX_YEARS = [2022, 2023, 2024, 2025, 2026] as const;
export const supportedTaxYearSchema = z.literal(SUPPORTED_TAX_YEARS);

export type SupportedTaxYear = z.infer<typeof supportedTaxYearSchema>;

export const DEFAULT_TAX_YEAR: SupportedTaxYear = 2025;

export type Jahreswerte = {
  grundfreibetrag_cent: number;
  an_pauschbetrag_cent: number;
  pflicht_lohngrenze_cent: number;
  entfernung_bis_20_km_cent: number;
  entfernung_ab_21_km_cent: number;
  entfernung_hoechstbetrag_cent: number;
  homeoffice_tag_cent: number;
  homeoffice_max_tage: number;
  sparer_pauschbetrag_cent: number;
  freigrenze_23_cent: number;
  freigrenze_22_nr3_cent: number;
  gwg_netto_cent: number;
  altersvorsorge_pct: number;
  altersvorsorge_hoechstbetrag_cent: number;
  verpflegung_8h_cent: number;
  verpflegung_24h_cent: number;
  mobilitaetspraemie_pct: number;
  mobilitaetspraemie_min_cent: number;
  frist_pflicht: string;
  frist_antrag: string;
};

export const GWG_NETTO_CENT = 80_000;

const unveraendert = {
  entfernung_ab_21_km_cent: 38,
  entfernung_hoechstbetrag_cent: 450_000,
  freigrenze_22_nr3_cent: 25_600,
  gwg_netto_cent: GWG_NETTO_CENT,
  verpflegung_8h_cent: 1_400,
  verpflegung_24h_cent: 2_800,
  mobilitaetspraemie_pct: 14,
  mobilitaetspraemie_min_cent: 1_000,
};

const bis2025 = { ...unveraendert, entfernung_bis_20_km_cent: 30 };

export const JAHRESWERTE = {
  2022: {
    ...bis2025,
    grundfreibetrag_cent: 1_034_700,
    an_pauschbetrag_cent: 120_000,
    pflicht_lohngrenze_cent: 1_315_000, // WHY: fixed amount in § 46 Abs. 2 Nr. 3 and 4 EStG 2022, later years add up allowances
    homeoffice_tag_cent: 500,
    homeoffice_max_tage: 120,
    sparer_pauschbetrag_cent: 80_100,
    freigrenze_23_cent: 60_000,
    altersvorsorge_pct: 94,
    altersvorsorge_hoechstbetrag_cent: 2_563_900,
    frist_pflicht: "2023-10-02",
    frist_antrag: "2026-12-31",
  },
  2023: {
    ...bis2025,
    grundfreibetrag_cent: 1_090_800,
    an_pauschbetrag_cent: 123_000,
    pflicht_lohngrenze_cent: 1_217_400,
    homeoffice_tag_cent: 600,
    homeoffice_max_tage: 210,
    sparer_pauschbetrag_cent: 100_000,
    freigrenze_23_cent: 60_000,
    altersvorsorge_pct: 100,
    altersvorsorge_hoechstbetrag_cent: 2_652_800,
    frist_pflicht: "2024-09-02",
    frist_antrag: "2027-12-31",
  },
  2024: {
    ...bis2025,
    grundfreibetrag_cent: 1_178_400,
    an_pauschbetrag_cent: 123_000,
    pflicht_lohngrenze_cent: 1_305_000,
    homeoffice_tag_cent: 600,
    homeoffice_max_tage: 210,
    sparer_pauschbetrag_cent: 100_000,
    freigrenze_23_cent: 100_000,
    altersvorsorge_pct: 100,
    altersvorsorge_hoechstbetrag_cent: 2_756_600,
    frist_pflicht: "2025-07-31",
    frist_antrag: "2029-01-02", // WHY: 31.12.2028 is a Sunday, § 108 Abs. 3 AO
  },
  2025: {
    ...bis2025,
    grundfreibetrag_cent: 1_209_600,
    an_pauschbetrag_cent: 123_000,
    pflicht_lohngrenze_cent: 1_336_200,
    homeoffice_tag_cent: 600,
    homeoffice_max_tage: 210,
    sparer_pauschbetrag_cent: 100_000,
    freigrenze_23_cent: 100_000,
    altersvorsorge_pct: 100,
    altersvorsorge_hoechstbetrag_cent: 2_934_400,
    frist_pflicht: "2026-07-31",
    frist_antrag: "2029-12-31",
  },
  2026: {
    ...unveraendert,
    entfernung_bis_20_km_cent: unveraendert.entfernung_ab_21_km_cent,
    grundfreibetrag_cent: 1_234_800,
    an_pauschbetrag_cent: 123_000,
    pflicht_lohngrenze_cent: 1_361_400,
    homeoffice_tag_cent: 600,
    homeoffice_max_tage: 210,
    sparer_pauschbetrag_cent: 100_000,
    freigrenze_23_cent: 100_000,
    altersvorsorge_pct: 100,
    altersvorsorge_hoechstbetrag_cent: 3_082_600,
    frist_pflicht: "2027-08-02",
    frist_antrag: "2030-12-31",
  },
} as const satisfies Record<SupportedTaxYear, Jahreswerte>;

export const DATENART = {
  2022: "ESt_2022",
  2023: "ESt_2023",
  2024: "ESt_2024",
  2025: "ESt_2025",
  2026: "ESt_2026",
} as const satisfies Record<SupportedTaxYear, `ESt_${SupportedTaxYear}`>;

const germanYear = new Intl.DateTimeFormat("de-DE", { year: "numeric", timeZone: "Europe/Berlin" });

export function steuerjahrAbgeschlossen(jahr: SupportedTaxYear): boolean {
  return jahr < Number(germanYear.format(new Date()));
}

export function workShareCent(grossCent: number, sharePct: number): number {
  return Math.round((grossCent * sharePct) / 100);
}

export function arbeitsmittelGwg(
  jahr: SupportedTaxYear,
  datum: string | undefined,
  { betrag_cent, ust_pct, ist_computer }: { betrag_cent: number; ust_pct: number; ist_computer?: boolean },
) {
  const nettoCent = Math.round(betrag_cent / (1 + ust_pct / 100));
  const kaufjahr = supportedTaxYearSchema.safeParse(datum ? Number(datum.slice(0, 4)) : jahr);
  const grenzeCent = JAHRESWERTE[kaufjahr.success ? kaufjahr.data : jahr].gwg_netto_cent;
  return { nettoCent, grenzeCent, sofort: ist_computer === true || nettoCent <= grenzeCent };
}
