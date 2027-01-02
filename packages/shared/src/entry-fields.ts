import type { Entry } from "./contracts/entry";

type PayloadKey<T> = T extends object ? keyof T : never;
type EntryPath = keyof Entry | `payload.${PayloadKey<Entry["payload"]>}`;

export const ENTRY_LABELS = {
  offen: "Ohne Zuordnung",
  lstb: "Lohnsteuerbescheinigung",
  "n.wege": "Wege zur Arbeit",
  "n.homeoffice": "Homeoffice",
  "n.arbeitsmittel": "Arbeitsmittel",
  "n.berufsverband": "Berufsverband",
  "n.fortbildung": "Fortbildung",
  "n.reise": "Dienstreise",
  "n.verpflegung": "Verpflegung",
  "n.sonstige": "Sonstige Werbungskosten",
  "kap.bescheinigung": "Steuerbescheinigung (Kapitalerträge)",
  "kap.ohne_abzug": "Kapitalerträge ohne Steuerabzug",
  "so.veraeusserung": "Krypto-Verkauf oder -Tausch",
  "so.leistung": "Krypto-Leistung (Staking, Lending, Airdrop)",
  "sa.kirchensteuer": "Kirchensteuer außerhalb der Lohnsteuerbescheinigung",
  "sa.spende": "Spenden und Mitgliedsbeiträge",
  "vor.kv_meldung": "Kranken- und Pflegeversicherung (Kassenmeldung)",
  "vor.versicherung": "Sonstige Versicherungsbeiträge",
  "est1a.lohnersatz": "Einkommensersatzleistungen",
} satisfies Record<Entry["kind"], string>;

export type EntryFieldSpec = {
  name: EntryPath;
  label: string;
  nr?: string;
  section?: string;
  help?: string;
  hint?: string;
  optional?: boolean;
  defaultValue?: string | number;
} & (
  | { type: "text" | "date" | "number" | "euro" | "checkbox" }
  | { type: "kind" }
  | { type: "select"; options: ReadonlyArray<readonly [string | number, string]> }
);

const euro = (name: EntryPath, label: string, optional = false, nr?: string): EntryFieldSpec => ({
  name,
  label,
  type: "euro",
  optional,
  nr,
});

const inSection = (section: string, specs: EntryFieldSpec[]): EntryFieldSpec[] =>
  specs.map((spec) => ({ ...spec, section }));

const number = (name: EntryPath, label: string, defaultValue?: number): EntryFieldSpec => ({
  name,
  label,
  type: "number",
  defaultValue,
});

export const WORK_SHARE_HELP =
  "Bei gemischter Nutzung muss die Aufteilung nachvollziehbar sein. Bei PCs sind bis zu etwa 10\u00a0% Privatnutzung unschädlich (H 9.12 LStH).";

export const ENTRY_FIELDS = {
  lstb: [
    ...inSection("Arbeitgeber & Steuerklasse", [
      { name: "payload.arbeitgeber_label", label: "Arbeitgeber", type: "text" },
      {
        name: "payload.steuerklasse",
        label: "Steuerklasse",
        type: "select",
        options: [1, 2, 3, 4, 5, 6].map((klasse) => [klasse, String(klasse)] as const),
      },
    ]),
    ...inSection("Lohn & Steuerabzug", [
      {
        ...euro("payload.brutto_cent", "Bruttoarbeitslohn", false, "3"),
        hint: "Für Kurzarbeitergeld, Abfindung und Lohn für mehrere Jahre gibt es noch kein Feld.",
      },
      euro("payload.lohnsteuer_cent", "Einbehaltene Lohnsteuer", false, "4"),
      euro("payload.soli_cent", "Solidaritätszuschlag", false, "5"),
      euro("payload.kist_cent", "Kirchensteuer", false, "6"),
    ]),
    ...inSection("Rentenversicherung", [
      euro("payload.rv_ag_cent", "Rentenversicherung (Arbeitgeberanteil)", false, "22a"),
      euro("payload.rv_an_cent", "Rentenversicherung (Arbeitnehmeranteil)", false, "23a"),
    ]),
    ...inSection("Kranken-, Pflege- und Arbeitslosenversicherung", [
      euro("payload.kv_an_cent", "Krankenversicherung (Arbeitnehmeranteil)", false, "25"),
      euro("payload.pv_an_cent", "Pflegeversicherung (Arbeitnehmeranteil)", false, "26"),
      euro("payload.av_an_cent", "Arbeitslosenversicherung (Arbeitnehmeranteil)", false, "27"),
    ]),
    ...inSection("Zuschüsse & Fahrtkosten", [
      euro("payload.ag_fahrt_stfrei_cent", "Steuerfreie Fahrtkostenzuschüsse", true, "17"),
      euro("payload.ag_fahrt_pausch_cent", "Pauschal besteuerte Fahrtkostenzuschüsse", true, "18"),
      euro("payload.kv_zuschuss_24a_cent", "AG-Zuschuss gesetzliche Krankenversicherung", true, "24a"),
      euro("payload.kv_zuschuss_24b_cent", "AG-Zuschuss private Kranken- und Pflegeversicherung", true, "24b"),
      euro("payload.kv_zuschuss_24c_cent", "AG-Zuschuss gesetzliche Pflegeversicherung", true, "24c"),
    ]),
  ],
  "n.wege": [
    {
      name: "payload.staette_id",
      label: "Tätigkeitsstätte (ID oder Bezeichnung)",
      type: "text",
      defaultValue: "hauptstaette",
    },
    number("payload.km", "Einfache Entfernung (km)"),
    number("payload.km_pkw", "Davon mit eigenem oder überlassenem Auto (km)", 0),
    number("payload.km_sammel", "Davon mit Sammelbeförderung (km)", 0),
    number("payload.km_oepnv", "Davon mit ÖPNV, Motorrad, Fahrrad, zu Fuß oder als Mitfahrer (km)", 0),
    euro("payload.oepnv_kosten_cent", "Kosten für öffentliche Verkehrsmittel", true),
    {
      name: "payload.ziel",
      label: "Ziel",
      type: "select",
      optional: true,
      options: [
        [1, "Erste Tätigkeitsstätte"],
        [2, "Sammelpunkt oder weiträumiges Tätigkeitsgebiet"],
      ],
    },
  ],
  "n.homeoffice": [
    {
      name: "payload.kein_anderer_arbeitsplatz",
      label: "Kein anderer Arbeitsplatz verfügbar",
      type: "checkbox",
      hint: "Tage mit Fahrt zur Arbeit und Homeoffice zählt der Kalender bisher nur als Fahrt.",
    },
  ],
  "n.arbeitsmittel": [
    euro("payload.betrag_cent", "Kaufpreis (brutto)"),
    {
      name: "payload.ust_pct",
      label: "Umsatzsteuersatz",
      type: "select",
      options: [
        [19, "19 %"],
        [7, "7 %"],
        [0, "0 %"],
      ],
    },
    {
      ...number("payload.beruflicher_anteil_pct", "Beruflicher Anteil (%)", 100),
      help: WORK_SHARE_HELP,
    },
    { name: "payload.ist_computer", label: "Computer, Zubehör oder Software", type: "checkbox" },
    { ...number("payload.nutzungsdauer_jahre", "Nutzungsdauer (Jahre)"), optional: true },
  ],
  "n.berufsverband": [
    euro("payload.betrag_cent", "Beitrag"),
    { name: "payload.gewerkschaft", label: "Gewerkschaftsbeitrag", type: "checkbox" },
  ],
  "n.fortbildung": [
    euro("payload.betrag_cent", "Fortbildungskosten"),
    euro("payload.zuschuss_cent", "Erhaltener Zuschuss", true),
  ],
  "n.reise": [
    number("payload.tage", "Reisetage"),
    { name: "payload.firmenwagen", label: "Mit Firmenwagen", type: "checkbox" },
    euro("payload.uebernachtung_cent", "Übernachtungskosten", true),
    euro("payload.reisenebenkosten_cent", "Reisenebenkosten", true),
    euro("payload.erstattung_cent", "Erstattungen", true),
  ],
  "n.verpflegung": [
    number("payload.tage_8h", "Tage mit mehr als 8 Stunden Abwesenheit", 0),
    number("payload.tage_anab", "An- und Abreisetage", 0),
    number("payload.tage_24h", "Tage mit 24 Stunden Abwesenheit", 0),
    euro("payload.kuerzung_cent", "Kürzung für Mahlzeiten", true),
    euro("payload.erstattung_cent", "Erstattungen", true),
  ],
  "n.sonstige": [
    euro("payload.betrag_cent", "Betrag"),
    {
      name: "payload.art",
      label: "Art der Ausgaben",
      type: "select",
      options: [
        ["kontofuehrung", "Kontoführung"],
        ["bewerbung", "Bewerbung"],
        ["umzug", "Umzug"],
        ["sonstige", "Sonstiges"],
      ],
    },
  ],
  "kap.bescheinigung": [
    { name: "payload.institut_label", label: "Bank oder Broker", type: "text" },
    euro("payload.ertraege_cent", "Kapitalerträge"),
    { ...euro("payload.aktien_gewinn_cent", "Davon Gewinne aus Aktienverkäufen"), defaultValue: 0 },
    euro("payload.sparer_pb_cent", "Genutzter Sparer-Pauschbetrag"),
    euro("payload.kapest_cent", "Kapitalertragsteuer"),
    { ...euro("payload.soli_cent", "Solidaritätszuschlag"), defaultValue: 0 },
    { ...euro("payload.kist_cent", "Kirchensteuer"), defaultValue: 0 },
    {
      ...euro("payload.verlustbescheinigung_sonst_cent", "Verluste ohne Aktien laut Verlustbescheinigung"),
      defaultValue: 0,
    },
    {
      ...euro("payload.verlustbescheinigung_aktien_cent", "Aktienverluste laut Verlustbescheinigung"),
      defaultValue: 0,
    },
    euro("payload.ausl_st_angerechnet_cent", "Angerechnete ausländische Steuern", true),
    euro("payload.ausl_st_offen_cent", "Noch nicht angerechnete ausländische Steuern", true),
  ],
  "kap.ohne_abzug": [
    { name: "payload.quelle_label", label: "Bank, Broker oder Plattform", type: "text" },
    { name: "payload.inland", label: "Inländische Quelle", type: "checkbox" },
    {
      ...euro("payload.ertraege_cent", "Kapitalerträge vor Verlusten"),
      hint: "Ohne Fonds und ETFs. Sie gehören in die Anlage KAP-INV, die Tax-Tracker noch nicht unterstützt.",
    },
    euro("payload.aktien_gewinn_cent", "Davon Gewinne aus Aktienverkäufen", true),
    euro("payload.verlust_sonst_cent", "Verluste ohne Aktien", true),
    euro("payload.verlust_aktien_cent", "Verluste aus Aktienverkäufen", true),
    euro("payload.ausl_st_offen_cent", "Anrechenbare ausländische Quellensteuer", true),
  ],
  "so.veraeusserung": [
    { name: "payload.asset", label: "Kryptowert", type: "text" },
    { name: "payload.plattform", label: "Börse oder Anbieter", type: "text" },
    {
      name: "payload.angeschafft_am",
      label: "Angeschafft am",
      type: "date",
      hint: "Lassen sich mehrere Käufe nicht einzeln zuordnen, gelten je Wallet die ältesten als zuerst verkauft.",
    },
    { name: "payload.veraeussert_am", label: "Verkauft oder getauscht am", type: "date" },
    euro("payload.erloes_cent", "Veräußerungspreis"),
    euro("payload.anschaffung_cent", "Anschaffungskosten"),
    { ...euro("payload.wk_cent", "Gebühren"), defaultValue: 0 },
  ],
  "so.leistung": [
    {
      name: "payload.art",
      label: "Art der Leistung",
      type: "select",
      options: [
        ["staking", "Staking"],
        ["lending", "Lending"],
        ["airdrop", "Airdrop"],
        ["sonstige", "Sonstige Leistung"],
      ],
    },
    euro("payload.betrag_cent", "Wert bei Zufluss"),
    euro("payload.wk_cent", "Werbungskosten", true),
  ],
  "sa.kirchensteuer": [
    euro("payload.betrag_cent", "Kirchensteuer"),
    {
      name: "payload.richtung",
      label: "Zahlung oder Erstattung",
      type: "select",
      options: [
        ["gezahlt", "Gezahlt"],
        ["erstattet", "Erstattet"],
      ],
    },
  ],
  "sa.spende": [
    euro("payload.betrag_cent", "Spende oder Mitgliedsbeitrag"),
    {
      name: "payload.empfaenger_art",
      label: "Empfänger",
      type: "select",
      options: [
        ["gemeinnuetzig", "Steuerbegünstigte Organisation im Inland"],
        ["partei", "Politische Partei"],
      ],
    },
  ],
  "vor.kv_meldung": [
    euro("payload.kv_basis_cent", "Basisbeitrag zur gesetzlichen Krankenversicherung"),
    euro("payload.ohne_krankengeld_cent", "Davon ohne Anspruch auf Krankengeld", true),
    euro("payload.pv_cent", "Pflegeversicherungsbeitrag"),
    euro("payload.erstattet_cent", "Erstattete Basisbeiträge", true),
    euro("payload.erstattet_mit_krankengeld_cent", "Davon mit Anspruch auf Krankengeld", true),
    euro("payload.zuschuss_cent", "Steuerfreie Zuschüsse", true),
    euro("payload.wahl_cent", "Wahlleistungen und Zusatzversicherungen nach Erstattungen", true),
  ],
  "vor.versicherung": [
    euro("payload.betrag_cent", "Versicherungsbeitrag"),
    {
      name: "payload.art",
      label: "Versicherungsart",
      type: "select",
      options: [
        ["bu", "Berufs- oder Erwerbsunfähigkeit"],
        ["unfall_haftpflicht_risiko", "Unfall, Haftpflicht oder Risikoleben"],
      ],
    },
  ],
  "est1a.lohnersatz": [
    euro("payload.betrag_cent", "Einkommensersatzleistung außerhalb der Lohnsteuerbescheinigung"),
    { name: "payload.ausland", label: "Vergleichbare Leistung aus EU, EWR oder der Schweiz", type: "checkbox" },
  ],
  offen: [euro("payload.betrag_cent", "Betrag", true)],
} satisfies Record<Entry["kind"], readonly EntryFieldSpec[]>;

export const TRAVEL_FIELDS = {
  kosten: [euro("payload.fahrtkosten_cent", "Fahrtkosten")],
  kilometer: [
    number("payload.km_gefahren", "Gefahrene Kilometer"),
    {
      name: "payload.fahrzeug",
      label: "Fahrzeug",
      type: "select",
      options: [
        ["pkw", "Pkw"],
        ["sonst_motor", "Anderes motorisiertes Fahrzeug"],
      ],
    },
  ],
} satisfies Record<"kosten" | "kilometer", readonly EntryFieldSpec[]>;
