/**
 * Beispieldaten für den UI-Mock. Erfunden, keine echten Steuerdaten.
 * Die Feldkennungen stammen aus der ERiC-Schema-Dokumentation ESt 2025 (E10-2025),
 * Pauschalen und Höchstbeträge aus den Jahreswerten für den Veranlagungszeitraum 2025.
 * Summen werden hier berechnet und nirgends in der Oberfläche von Hand eingetragen.
 */

export type Anlage = "N" | "KAP" | "SO";
export type Herkunft = "beleg" | "nutzer" | "geschaetzt";
export type Quelle = "Claude" | "ChatGPT" | "Web-App";

export interface Beleg {
  id: string;
  /** ISO-Datum des Belegs */
  datum: string;
  titel: string;
  /** Dateiname, `null` bei einer reinen Nutzerangabe */
  datei: string | null;
  kategorie: Kategorie;
  /** `null` heißt: noch keiner Anlage zugeordnet, wird nicht übermittelt */
  anlage: Anlage | null;
  /** ERiC-Feldkennung(en); bei Pauschalen (Wege, Homeoffice) übermittelt ELSTER Rohwerte (Tage/km) statt Euro */
  feld: string | null;
  herkunft: Herkunft;
  /** Betrag in Euro; bei Pauschalen die berechnete Vorschau */
  betrag: number;
  erfasstUeber: Quelle;
}

export const STEUERJAHR = 2025;

export const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"] as const;
export const MONATE_LANG = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
] as const;

export const ANLAGEN: Record<Anlage, { titel: string; summenTitel: string }> = {
  N: { titel: "Anlage N", summenTitel: "Werbungskosten" },
  KAP: { titel: "Anlage KAP", summenTitel: "Kapitalerträge" },
  SO: { titel: "Anlage SO", summenTitel: "Private Veräußerungsgeschäfte" },
};

export const HERKUNFT: Record<Herkunft, { titel: string; beschreibung: string }> = {
  beleg: { titel: "Beleg", beschreibung: "Aus einem hochgeladenen Beleg gelesen" },
  nutzer: { titel: "Angabe", beschreibung: "Von dir im Chat oder in der Web-App angegeben" },
  geschaetzt: { titel: "Geschätzt", beschreibung: "Unsicher gelesen, bitte prüfen" },
};

export const KATEGORIEN = [
  "Arbeitsmittel",
  "Wege zur Arbeit",
  "Homeoffice",
  "Berufsverbände",
  "Kontoführung",
  "Kapitalerträge",
  "Private Veräußerungsgeschäfte",
  "Ohne Zuordnung",
] as const;

export type Kategorie = (typeof KATEGORIEN)[number];

export const ZUORDNUNG: Record<Kategorie, { anlage: Anlage | null; feld: string | null; hinweis?: string }> = {
  Arbeitsmittel: { anlage: "N", feld: "E0204402" },
  "Wege zur Arbeit": {
    anlage: "N",
    feld: "E0203503 / E0203504",
    hinweis: "An ELSTER gehen Tage und km; der Betrag ist die berechnete Pauschale.",
  },
  Homeoffice: {
    anlage: "N",
    feld: "E0204507",
    hinweis: "An ELSTER gehen Kalendertage; der Betrag ist die berechnete Pauschale.",
  },
  Berufsverbände: { anlage: "N", feld: "E0204003" },
  Kontoführung: { anlage: "N", feld: "E0205406" },
  Kapitalerträge: { anlage: "KAP", feld: "E1900701" },
  "Private Veräußerungsgeschäfte": { anlage: "SO", feld: "E0304703" },
  "Ohne Zuordnung": { anlage: null, feld: null },
};

const HOMEOFFICE_TAGE = 148;
const HOMEOFFICE_SATZ = 6;
const BUERO_TAGE = 62;
const ENTFERNUNG_KM = 18;
const ENTFERNUNG_SATZ = 0.3;

export const BELEGE: readonly Beleg[] = [
  {
    id: "b-01",
    datum: "2025-01-08",
    titel: "Druckerpapier und Toner",
    datei: "bueromarkt_0108.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 38.49,
    erfasstUeber: "Claude",
  },
  {
    id: "b-02",
    datum: "2025-01-22",
    titel: "Fachbuch Einkommensteuerrecht",
    datei: "fachbuch_rechnung.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 54.9,
    erfasstUeber: "Claude",
  },
  {
    id: "b-03",
    datum: "2025-02-10",
    titel: "Jahresbeitrag Berufsverband",
    datei: "beitragsbescheinigung_2025.pdf",
    kategorie: "Berufsverbände",
    anlage: "N",
    feld: "E0204003",
    herkunft: "beleg",
    betrag: 216,
    erfasstUeber: "Claude",
  },
  {
    id: "b-04",
    datum: "2025-03-03",
    titel: "Monitor, 27 Zoll",
    datei: "monitor_rechnung.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 329,
    erfasstUeber: "Claude",
  },
  {
    id: "b-05",
    datum: "2025-03-27",
    titel: "Headset",
    datei: "headset_0327.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 74.99,
    erfasstUeber: "ChatGPT",
  },
  {
    id: "b-06",
    datum: "2025-04-11",
    titel: "Bürostuhl",
    datei: "buerostuhl_rechnung.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 289,
    erfasstUeber: "Claude",
  },
  {
    id: "b-07",
    datum: "2025-05-17",
    titel: "Rechnung Zahnreinigung",
    datei: "zahnarzt_0517.pdf",
    kategorie: "Ohne Zuordnung",
    anlage: null,
    feld: null,
    herkunft: "beleg",
    betrag: 95,
    erfasstUeber: "Claude",
  },
  {
    id: "b-08",
    datum: "2025-06-06",
    titel: "Tastatur",
    datei: "tastatur_0606.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 89.9,
    erfasstUeber: "Claude",
  },
  {
    id: "b-09",
    datum: "2025-07-02",
    titel: "Spendenquittung",
    datei: "spende_0702.jpg",
    kategorie: "Ohne Zuordnung",
    anlage: null,
    feld: null,
    herkunft: "beleg",
    betrag: 50,
    erfasstUeber: "ChatGPT",
  },
  {
    id: "b-10",
    datum: "2025-08-19",
    titel: "Krypto-Verkäufe laut Export",
    datei: "krypto_export_2025.csv",
    kategorie: "Private Veräußerungsgeschäfte",
    anlage: "SO",
    feld: "E0304703",
    herkunft: "beleg",
    betrag: 96.1,
    erfasstUeber: "Claude",
  },
  {
    id: "b-11",
    datum: "2025-09-15",
    titel: "Fachzeitschrift, Jahresabo",
    datei: "abo_rechnung_2025.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 119,
    erfasstUeber: "Claude",
  },
  {
    id: "b-12",
    datum: "2025-10-23",
    titel: "Quittung, Foto unscharf",
    datei: "IMG_4471.jpg",
    kategorie: "Ohne Zuordnung",
    anlage: null,
    feld: null,
    herkunft: "geschaetzt",
    betrag: 23.4,
    erfasstUeber: "Claude",
  },
  {
    id: "b-13",
    datum: "2025-11-04",
    titel: "Webcam",
    datei: "webcam_1104.pdf",
    kategorie: "Arbeitsmittel",
    anlage: "N",
    feld: "E0204402",
    herkunft: "beleg",
    betrag: 59.9,
    erfasstUeber: "Claude",
  },
  {
    id: "b-14",
    datum: "2025-11-28",
    titel: "Kontoführung, Pauschale",
    datei: null,
    kategorie: "Kontoführung",
    anlage: "N",
    feld: "E0205406",
    herkunft: "nutzer",
    betrag: 16,
    erfasstUeber: "Web-App",
  },
  {
    id: "b-15",
    datum: "2025-12-19",
    titel: `Homeoffice, ${HOMEOFFICE_TAGE} Tage`,
    datei: null,
    kategorie: "Homeoffice",
    anlage: "N",
    feld: "E0204507",
    herkunft: "nutzer",
    betrag: HOMEOFFICE_TAGE * HOMEOFFICE_SATZ,
    erfasstUeber: "Claude",
  },
  {
    id: "b-16",
    datum: "2025-12-19",
    titel: `Wege zur Arbeit, ${BUERO_TAGE} Tage, ${ENTFERNUNG_KM} km`,
    datei: null,
    kategorie: "Wege zur Arbeit",
    anlage: "N",
    feld: "E0203503 / E0203504",
    herkunft: "nutzer",
    betrag: BUERO_TAGE * ENTFERNUNG_KM * ENTFERNUNG_SATZ,
    erfasstUeber: "Claude",
  },
  {
    id: "b-17",
    datum: "2025-12-31",
    titel: "Jahressteuerbescheinigung Depot",
    datei: "steuerbescheinigung_2025.pdf",
    kategorie: "Kapitalerträge",
    anlage: "KAP",
    feld: "E1900701",
    herkunft: "beleg",
    betrag: 412.36,
    erfasstUeber: "Claude",
  },
];

function summe(belege: readonly Beleg[], anlage: Anlage): number {
  let total = 0;
  for (const beleg of belege) {
    if (beleg.anlage === anlage) total += beleg.betrag;
  }
  return Math.round(total * 100) / 100;
}

export const SUMMEN: Record<Anlage, number> = {
  N: summe(BELEGE, "N"),
  KAP: summe(BELEGE, "KAP"),
  SO: summe(BELEGE, "SO"),
};

export const OFFENE_BELEGE = BELEGE.filter((beleg) => beleg.anlage === null).length;

/** Jahreswerte für den Veranlagungszeitraum 2025. */
export const JAHRESWERTE = {
  arbeitnehmerPauschbetrag: 1230,
  homeofficeSatz: HOMEOFFICE_SATZ,
  homeofficeHoechstbetrag: 1260,
  homeofficeHoechsttage: 210,
  sparerPauschbetrag: 1000,
  freigrenzeVeraeusserung: 1000,
} as const;

export interface Pauschale {
  id: string;
  titel: string;
  /** Angesetzter Wert */
  wert: number;
  /** Grenze, gegen die gemessen wird */
  grenze: number;
  einheit: "€" | "Tage";
  hinweis: string;
}

export const PAUSCHALEN: readonly Pauschale[] = [
  {
    id: "homeoffice",
    titel: "Homeoffice-Tagespauschale",
    wert: HOMEOFFICE_TAGE,
    grenze: JAHRESWERTE.homeofficeHoechsttage,
    einheit: "Tage",
    hinweis: `${HOMEOFFICE_TAGE} Tage zu je ${HOMEOFFICE_SATZ},00 €, Höchstbetrag 1.260,00 €`,
  },
  {
    id: "sparer",
    titel: "Sparer-Pauschbetrag",
    wert: SUMMEN.KAP,
    grenze: JAHRESWERTE.sparerPauschbetrag,
    einheit: "€",
    hinweis: "Kapitalerträge laut Jahressteuerbescheinigung",
  },
  {
    id: "freigrenze",
    titel: "Freigrenze private Veräußerungsgeschäfte",
    wert: SUMMEN.SO,
    grenze: JAHRESWERTE.freigrenzeVeraeusserung,
    einheit: "€",
    hinweis: "Ab 1.000,00 € Gewinn ist der gesamte Betrag steuerpflichtig",
  },
];

export const HOMEOFFICE = {
  tage: HOMEOFFICE_TAGE,
  satz: HOMEOFFICE_SATZ,
  betrag: HOMEOFFICE_TAGE * HOMEOFFICE_SATZ,
  hoechstbetrag: JAHRESWERTE.homeofficeHoechstbetrag,
  resttage: JAHRESWERTE.homeofficeHoechsttage - HOMEOFFICE_TAGE,
} as const;

export const WEGE = { tage: BUERO_TAGE, km: ENTFERNUNG_KM } as const;

/** Angaben, die nur du in der Web-App einträgst (Datenklasse B). Das Modell sieht nur, ob sie gefüllt sind. */
export interface Stammfeld {
  feld: string;
  titel: string;
  /** Maskierte Anzeige, `null` wenn noch nichts eingetragen ist */
  anzeige: string | null;
}

export const STAMMFELDER: readonly Stammfeld[] = [
  { feld: "E0100201", titel: "Name", anzeige: "L•••••" },
  { feld: "E0100301", titel: "Vorname", anzeige: "M•••" },
  { feld: "E0100401", titel: "Geburtsdatum", anzeige: "••.••.1993" },
  { feld: "E0100081", titel: "Identifikationsnummer", anzeige: "•• ••• ••• 417" },
  { feld: "E0102102", titel: "IBAN", anzeige: "DE•• •••• •••• •••• •••• 48" },
];

export interface Erklaerungszeile {
  feld: string;
  titel: string;
  wert: string;
  herkunft: Herkunft | "berechnet";
  /** Anzahl der Belege hinter dem Wert */
  belege: number;
}

function anzahl(kategorie: Kategorie): number {
  return BELEGE.filter((beleg) => beleg.kategorie === kategorie).length;
}

function kategorieSumme(kategorie: Kategorie): number {
  let total = 0;
  for (const beleg of BELEGE) {
    if (beleg.kategorie === kategorie) total += beleg.betrag;
  }
  return Math.round(total * 100) / 100;
}

const euro = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const ERKLAERUNG: Record<Anlage, readonly Erklaerungszeile[]> = {
  N: [
    { feld: "E0200201", titel: "Bruttoarbeitslohn", wert: euro.format(48600), herkunft: "beleg", belege: 1 },
    { feld: "E0200301", titel: "Lohnsteuer", wert: euro.format(7214), herkunft: "beleg", belege: 1 },
    { feld: "E0200401", titel: "Solidaritätszuschlag", wert: euro.format(0), herkunft: "beleg", belege: 1 },
    {
      feld: "E0200501",
      titel: "Kirchensteuer des Arbeitnehmers",
      wert: euro.format(649.26),
      herkunft: "beleg",
      belege: 1,
    },
    {
      feld: "E0203503",
      titel: "Erste Tätigkeitsstätte, aufgesucht an Tagen",
      wert: String(BUERO_TAGE),
      herkunft: "nutzer",
      belege: 0,
    },
    {
      feld: "E0203504",
      titel: "Einfache Entfernung in Kilometern",
      wert: String(ENTFERNUNG_KM),
      herkunft: "nutzer",
      belege: 0,
    },
    {
      feld: "E0204402",
      titel: "Arbeitsmittel",
      wert: euro.format(kategorieSumme("Arbeitsmittel")),
      herkunft: "beleg",
      belege: anzahl("Arbeitsmittel"),
    },
    {
      feld: "E0204507",
      titel: "Homeoffice, Kalendertage",
      wert: String(HOMEOFFICE_TAGE),
      herkunft: "nutzer",
      belege: 0,
    },
    {
      feld: "E0204003",
      titel: "Beiträge zu Berufsverbänden",
      wert: euro.format(kategorieSumme("Berufsverbände")),
      herkunft: "beleg",
      belege: anzahl("Berufsverbände"),
    },
    {
      feld: "E0205406",
      titel: "Sonstiges: Kontoführung",
      wert: euro.format(kategorieSumme("Kontoführung")),
      herkunft: "nutzer",
      belege: 0,
    },
  ],
  KAP: [
    { feld: "E1900701", titel: "Kapitalerträge", wert: euro.format(SUMMEN.KAP), herkunft: "beleg", belege: 1 },
    {
      feld: "E1901401",
      titel: "In Anspruch genommener Sparer-Pauschbetrag",
      wert: euro.format(SUMMEN.KAP),
      herkunft: "beleg",
      belege: 1,
    },
    { feld: "E1904701", titel: "Kapitalertragsteuer", wert: euro.format(0), herkunft: "beleg", belege: 1 },
  ],
  SO: [
    { feld: "E0304403", titel: "Veräußerungspreis", wert: euro.format(1240), herkunft: "beleg", belege: 1 },
    {
      feld: "E0304506",
      titel: "Anschaffungskosten",
      wert: euro.format(1240 - SUMMEN.SO),
      herkunft: "beleg",
      belege: 1,
    },
    { feld: "E0304703", titel: "Gewinn / Verlust", wert: euro.format(SUMMEN.SO), herkunft: "berechnet", belege: 1 },
  ],
};

export type Schweregrad = "fehler" | "hinweis";

export interface Pruefmeldung {
  id: string;
  schweregrad: Schweregrad;
  feld: string;
  titel: string;
  text: string;
  /** Reiter der Erklärung, in dem das Feld liegt */
  ziel: "haupt" | Anlage;
  /** Gesetzt, wenn der Punkt außerhalb der Erklärung erledigt wird */
  href?: string;
}

export const PRUEFMELDUNGEN: readonly Pruefmeldung[] = [
  {
    id: "p-stnr",
    schweregrad: "fehler",
    feld: "Vorsatz/StNr",
    titel: "Steuernummer fehlt",
    text: "Ohne Steuernummer nimmt ELSTER die Erklärung nicht an. Trag sie im Hauptvordruck selbst ein.",
    ziel: "haupt",
  },
  {
    id: "p-kist",
    schweregrad: "hinweis",
    feld: "E0107601",
    titel: "Gezahlte Kirchensteuer nicht angegeben",
    text: "Laut Lohnsteuerbescheinigung wurde Kirchensteuer einbehalten, in der Anlage Sonderausgaben steht aber kein Betrag.",
    ziel: "N",
  },
  {
    id: "p-offen",
    schweregrad: "hinweis",
    feld: "Belege",
    titel: `${OFFENE_BELEGE} Belege ohne Zuordnung`,
    text: "Belege ohne Anlage werden nicht übermittelt. Ordne sie zu oder lass sie bewusst weg.",
    ziel: "N",
    href: "/app/belege?filter=offen",
  },
];

export interface Aktivitaet {
  id: string;
  zeit: string;
  quelle: Quelle;
  text: string;
  betrag: number | null;
}

export const AKTIVITAETEN: readonly Aktivitaet[] = [
  {
    id: "a-1",
    zeit: "31.12., 10:14",
    quelle: "Claude",
    text: "Jahressteuerbescheinigung gelesen, Anlage KAP",
    betrag: 412.36,
  },
  {
    id: "a-2",
    zeit: "19.12., 18:02",
    quelle: "Claude",
    text: "Homeoffice-Tage auf 148 gesetzt",
    betrag: HOMEOFFICE_TAGE * HOMEOFFICE_SATZ,
  },
  { id: "a-3", zeit: "28.11., 08:40", quelle: "Web-App", text: "Kontoführung von Hand ergänzt", betrag: 16 },
  { id: "a-4", zeit: "04.11., 21:27", quelle: "Claude", text: "Webcam als Arbeitsmittel erfasst", betrag: 59.9 },
  {
    id: "a-5",
    zeit: "23.10., 12:55",
    quelle: "Claude",
    text: "Quittung unsicher gelesen, Zuordnung offen",
    betrag: 23.4,
  },
];

export interface Zertifikat {
  id: string;
  datei: string;
  art: string;
  hochgeladen: string;
  gueltigBis: string;
  status: "aktiv" | "abgelaufen";
}

export const ZERTIFIKATE: readonly Zertifikat[] = [
  {
    id: "z-2",
    datei: "elster_zertifikat_2025.pfx",
    art: "Persönliches Zertifikat",
    hochgeladen: "2025-03-14",
    gueltigBis: "2028-03-14",
    status: "aktiv",
  },
  {
    id: "z-1",
    datei: "elster_zertifikat_2022.pfx",
    art: "Persönliches Zertifikat",
    hochgeladen: "2022-02-02",
    gueltigBis: "2025-02-02",
    status: "abgelaufen",
  },
];
