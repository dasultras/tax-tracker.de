import { z } from "zod";

// WHY: ESt_2026 is unknown to ERiC 44.3.6.0 and Vorsatz rule 109000009 blocks a VZ before Jan 1 of the following year
export const supportedTaxYearSchema = z.literal([2022, 2023, 2024, 2025]);

export type SupportedTaxYear = z.infer<typeof supportedTaxYearSchema>;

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

const unveraendert = {
  entfernung_bis_20_km_cent: 30,
  entfernung_ab_21_km_cent: 38,
  entfernung_hoechstbetrag_cent: 450_000,
  freigrenze_22_nr3_cent: 25_600,
  gwg_netto_cent: 80_000,
  verpflegung_8h_cent: 1_400,
  verpflegung_24h_cent: 2_800,
  mobilitaetspraemie_pct: 14,
  mobilitaetspraemie_min_cent: 1_000,
};

export const JAHRESWERTE = {
  2022: {
    ...unveraendert,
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
    ...unveraendert,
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
    ...unveraendert,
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
    ...unveraendert,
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
} as const satisfies Record<SupportedTaxYear, Jahreswerte>;

export const DATENART = {
  2022: "ESt_2022",
  2023: "ESt_2023",
  2024: "ESt_2024",
  2025: "ESt_2025",
} as const satisfies Record<SupportedTaxYear, `ESt_${SupportedTaxYear}`>;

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
