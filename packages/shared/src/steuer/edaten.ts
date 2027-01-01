import type { EdatenKind } from "../contracts/edaten";
import type { Entry } from "../contracts/entry";
import { parseEuro } from "../euro";
import { findNodes, findText, parseXml, type XmlNode } from "../xml";
import { sumBy } from "./berechne";
import { assertOwnHerstellerId, elsterXml, escapeXml } from "./build-est";
import type { SupportedTaxYear } from "./jahreswerte";

type Absender = { herstellerId: string; test: boolean };
type Dateninhaber = { idnr: string; jahr: SupportedTaxYear };

const CLEARINGSTELLE = '<Empfaenger id="L">CS</Empfaenger>';

function datenabholung({ herstellerId, test }: Absender, anfragen: string[]): string {
  assertOwnHerstellerId(herstellerId);
  return elsterXml({
    verfahren: "ElsterDatenabholung",
    datenart: "ElsterVaStDaten",
    testmerker: test ? "700000004" : undefined,
    herstellerId,
    bloecke: anfragen.map((anfrage, index) => ({
      ticket: String(index + 1),
      empfaenger: CLEARINGSTELLE,
      nutzdaten: `<Datenabholung xmlns="http://finkonsens.de/elster/elsterdatenabholung/v3" version="32">${anfrage}</Datenabholung>`,
    })),
  });
}

export function buildBelegAnfrage({ idnr, jahr, ...absender }: Absender & Dateninhaber): string {
  return datenabholung(absender, [`<Anfrage idnr="${escapeXml(idnr)}" veranlagungsjahr="${jahr}"/>`]);
}

export function buildBelegAbholung({
  idnr,
  jahr,
  ids,
  ...absender
}: Absender & Dateninhaber & { ids: string[] }): string {
  return datenabholung(
    absender,
    ids.map((id) => `<Abholung id="${escapeXml(id)}" idnr="${escapeXml(idnr)}" veranlagungsjahr="${jahr}"/>`),
  );
}

export function buildBelegFreischaltung({ herstellerId, test }: Absender): string {
  assertOwnHerstellerId(herstellerId);
  return elsterXml({
    verfahren: "ElsterBRM",
    datenart: "SpezRechtTeilnahme",
    testmerker: test ? "370000001" : undefined,
    herstellerId,
    bloecke: [
      {
        ticket: "1",
        empfaenger: CLEARINGSTELLE,
        nutzdaten: '<SpezRechtTeilnahme version="1"><Recht>AbrufEBelege</Recht></SpezRechtTeilnahme>',
      },
    ],
  });
}

type Payload<Kind extends Entry["kind"]> = Extract<Entry, { kind: Kind }>["payload"];
export type BelegEntry = {
  [Kind in EdatenKind]: { kind: Kind; payload: Payload<Kind> };
}[EdatenKind];

const UNKNOWN_EMPLOYER = "Arbeitgeber";
const legalForms = new Set([
  "gmbh",
  "ggmbh",
  "ag",
  "se",
  "kg",
  "kgaa",
  "ohg",
  "ug",
  "haftungsbeschränkt",
  "gbr",
  "egbr",
  "ev",
  "eg",
  "ek",
  "mbh",
  "co",
  "ltd",
]);

function employerWords(name: string): string[] {
  if (name.toLowerCase() === UNKNOWN_EMPLOYER.toLowerCase()) return [];
  return name
    .toLowerCase()
    .replace(/\be\.\s*([vkg])\b/g, "e$1")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !legalForms.has(word));
}

export function sameEmployer(left: string, right: string): boolean {
  const a = employerWords(left);
  const b = employerWords(right);
  const length = Math.min(a.length, b.length);
  return length > 0 && a.slice(0, length).every((word, i) => word === b[i]);
}

export function differingKeys(own: BelegEntry["payload"], reported: BelegEntry["payload"]): string[] {
  const keys = new Set([...Object.keys(own), ...Object.keys(reported)]);
  return [...keys].filter((key) => {
    if (key === "wahl_cent") return false;
    const a: unknown = Reflect.get(own, key);
    const b: unknown = Reflect.get(reported, key);
    if (a === b) return false;
    if (key === "arbeitgeber_label") return typeof a !== "string" || typeof b !== "string" || !sameEmployer(a, b);
    return (a || 0) !== (b || 0);
  });
}

export type NichtUebernommen = { label: string } & ({ cent: number } | { text: string });
type Zuordnung = { nichtUebernommen: NichtUebernommen[] } & (
  { entry: BelegEntry } | { entry: null; grund: string | null; sparzulagePruefen?: true }
);
export type Beleg = { titel: string } & Zuordnung;

const STAMMDATEN = "Stammdaten";
const ANDERE_PERSON = "Die Bescheinigung gehört laut IdNr zu einer anderen Person.";
const NEGATIV = "Die Bescheinigung enthält negative Beträge, die die App nicht abbilden kann.";

const ohneEntry = (grund: string | null, nichtUebernommen: NichtUebernommen[] = []): Zuordnung => ({
  entry: null,
  grund,
  nichtUebernommen,
});
const cent = (node: XmlNode, path: string) => parseEuro(findText(node, path) ?? "0");

const LSTB_LABELS: Record<string, string> = {
  AnzahlU: "Zeiträume ohne Anspruch auf Arbeitslohn",
  Grossbuchstaben: "Großbuchstaben",
  EhegKiSteuer: "Kirchensteuer des Ehegatten",
  ErmStBetrMKalJahr: "Entschädigungen und Arbeitslohn für mehrere Jahre",
  LeistungenProgVorbeh: "Leistungen mit Progressionsvorbehalt",
  KurzArbGeld: "Davon Kurzarbeitergeld",
  LSteuerMKalJahr: "Lohnsteuer auf ermäßigt besteuerten Arbeitslohn",
  SoliMKalJahr: "Solidaritätszuschlag auf ermäßigt besteuerten Arbeitslohn",
  KiSteuerArbnMKalJahr: "Kirchensteuer auf ermäßigt besteuerten Arbeitslohn",
  KiSteuerEhegMKalJahr: "Kirchensteuer des Ehegatten auf ermäßigt besteuerten Arbeitslohn",
  StPflichtArbLohnMKalJahr: "Nicht ermäßigt besteuerter Arbeitslohn für mehrere Jahre",
  StFreiArbLohnDBA: "Steuerfreier Arbeitslohn nach Doppelbesteuerungsabkommen",
  StFreiArbLohnATE: "Steuerfreier Arbeitslohn nach Auslandstätigkeitserlass",
  ArbgAnteilBerufsVers: "Berufsständische Versorgung (Arbeitgeberanteil)",
  ArbnAnteilBerufsVers: "Berufsständische Versorgung (Arbeitnehmeranteil)",
  BeitrPrKrankVers: "Beiträge zur privaten Kranken- und Pflegeversicherung",
  ArbnAnteilWBUmlage: "Winterbeschäftigungs-Umlage",
  ArbgAnteilZusatzVers: "Steuerpflichtiger Beitrag zur Zusatzversorgung",
  ArbnAnteilZusatzVers: "Zusatzversorgung (Arbeitnehmeranteil)",
  AnzahlArbTag: "Anzahl Arbeitstage",
  StFreiFahrtKAusw: "Steuerfreie Fahrtkosten bei Auswärtstätigkeit",
  StFreiVerpfleg: "Steuerfreie Verpflegung bei Auswärtstätigkeit",
  StFreiDopHaushalt: "Steuerfreie Leistungen bei doppelter Haushaltsführung",
  FreibetragDbaTuerkei: "Freibetrag DBA Türkei",
  VBez: "Versorgungsbezüge",
  ErmStVBezMKalJahr: "Ermäßigt besteuerte Versorgungsbezüge für mehrere Jahre",
  NErmStVBezMKalJahr: "Nicht ermäßigt besteuerte Versorgungsbezüge für mehrere Jahre",
  Kammerbeitrag: "Kammerbeitrag",
};

function mapLstb(beleg: XmlNode): Zuordnung {
  const zugeordnet = new Set<string>();
  const betrag = (name: string) => {
    zugeordnet.add(name);
    return cent(beleg, `Besteuerungsgrund/${name}`);
  };
  const elstam = findNodes(beleg, "Besteuerungsmerkmal/ELStAM");
  const elstamWerte = (path: string) => new Set(elstam.map((node) => findText(node, path) ?? "0"));
  // UPSTREAM: the official Vorberechnungen also assign the receipt by its first ELStAM block
  const [klasse = "0", ...weitereKlassen] = elstamWerte("Steuerklasse/Klasse");
  const payload = {
    arbeitgeber_label: findText(beleg, "ArbGName") ?? UNKNOWN_EMPLOYER,
    steuerklasse: Number(klasse),
    brutto_cent: betrag("BruttoArbLohn"),
    lohnsteuer_cent: betrag("LSteuer"),
    soli_cent: betrag("Soli"),
    kist_cent: betrag("ArbnKiSteuer"),
    rv_an_cent: betrag("ArbnAnteilRenVers"),
    rv_ag_cent: betrag("ArbgAnteilRenVers"),
    kv_an_cent: betrag("ArbnAnteilKrankVers"),
    pv_an_cent: betrag("ArbnAnteilPflegVers"),
    av_an_cent: betrag("ArbnAnteilArblVers"),
    ag_fahrt_stfrei_cent: betrag("StFreiArbgLeistg") || undefined,
    ag_fahrt_pausch_cent: betrag("PauschArbgLeistg") || undefined,
    kv_zuschuss_24a_cent: betrag("StFreiGeKrankVers") || undefined,
    kv_zuschuss_24b_cent: betrag("StFreiPrKrankVers") || undefined,
    kv_zuschuss_24c_cent: betrag("StFreiGePflegVers") || undefined,
  };

  const nichtUebernommen: NichtUebernommen[] = [];
  for (const text of weitereKlassen) if (text !== "0") nichtUebernommen.push({ label: "Weitere Steuerklasse", text });
  for (const [label, path] of [
    ["Eingetragener Steuerfreibetrag, siehe Jahresangaben", "Steuerfreibetrag"],
    ["Eingetragener Hinzurechnungsbetrag", "Hinzurechnungsbetrag"],
  ] as const)
    for (const wert of elstamWerte(path)) if (wert !== "0") nichtUebernommen.push({ label, cent: parseEuro(wert) });
  for (const node of findNodes(beleg, "Besteuerungsgrund").flatMap(({ children }) => children)) {
    if (zugeordnet.has(node.name)) continue;
    const label = LSTB_LABELS[node.name] ?? node.name;
    const text = node.children.length ? findText(node, "Wert") : node.text;
    if (!text || Number(text) === 0) continue;
    nichtUebernommen.push(/^-?\d+\.\d{2}$/.test(text) ? { label, cent: parseEuro(text) } : { label, text });
  }

  if (klasse === "0") return ohneEntry("Auf der Bescheinigung fehlt eine Steuerklasse von 1 bis 6.", nichtUebernommen);
  if (Object.values(payload).some((wert) => typeof wert === "number" && wert < 0))
    return ohneEntry(NEGATIV, nichtUebernommen);
  return { entry: { kind: "lstb", payload }, nichtUebernommen };
}

const KRV_ARTEN = {
  ohneKrankengeld: ["01"],
  mitKrankengeld: ["02"],
  pflege: ["05"],
  erstattet: ["06", "07", "10"],
  erstattetMitKrankengeld: ["07"],
  zuschuss: ["15", "16"],
  zuschussZurueck: ["17", "18"],
};
const KRV_ZUGEORDNET = new Set(Object.values(KRV_ARTEN).flat());
const KRV_GESAMT: Record<string, string> = {
  "11": "Gesamtbeitrag Krankenversicherung inklusive Wahlleistungen",
  "12": "Erstatteter Gesamtbeitrag Krankenversicherung",
  "13": "Gesamtbeitrag Pflegeversicherung inklusive Zusatzversicherung",
  "14": "Erstatteter Gesamtbeitrag Pflegeversicherung",
};

function mapKrv(beleg: XmlNode, idnr: string): Zuordnung {
  // UPSTREAM: same assignment as VaSt_KRV_Gesamt in the official Vorberechnungen
  const weitere = findNodes(beleg, "BetroffenerFall/BetroffenePerson/WeiterePerson");
  const firma = weitere.some((person) => findText(person, "NNPers/Firmenname"));
  const nehmer = weitere.map((person) => findText(person, "NatPerson/IdNr")).find(Boolean);
  if (!firma && nehmer !== idnr) return ohneEntry(ANDERE_PERSON);

  const nichtUebernommen: NichtUebernommen[] = [];
  const eigene: { art: string; betrag: number }[] = [];
  for (const daten of findNodes(beleg, "Vertragsdaten/Beitragsdaten")) {
    if (!/^(?:EUR|Euro|€)$/i.test(findText(daten, "Waehrung") ?? "EUR"))
      return ohneEntry("Die Bescheinigung enthält Beträge in einer anderen Währung als Euro.");
    const art = findText(daten, "BetragArt") ?? "";
    const betrag = cent(daten, "Betrag");
    if (findText(daten, "MerkmalBeitragArt") !== "1")
      nichtUebernommen.push({ label: "Beitrag zur privaten Kranken- oder Pflegeversicherung", cent: betrag });
    else if (!KRV_ZUGEORDNET.has(art))
      nichtUebernommen.push({ label: KRV_GESAMT[art] ?? `Beitragsart ${art}`, cent: betrag });
    else if (!firma && findText(daten, "MerkmalBeiTrag") === "1")
      nichtUebernommen.push({ label: "Von Dritten getragener Beitrag", cent: betrag });
    else eigene.push({ art, betrag });
  }
  if (!eigene.some(({ betrag }) => betrag))
    return ohneEntry(
      "Die Bescheinigung enthält keine eigenen Beiträge zur gesetzlichen Versicherung.",
      nichtUebernommen,
    );

  const summe = (feld: keyof typeof KRV_ARTEN) =>
    sumBy(eigene, ({ art, betrag }) => (KRV_ARTEN[feld].includes(art) ? betrag : 0));
  const zuschuss = summe("zuschuss") - summe("zuschussZurueck");
  if (zuschuss < 0) return ohneEntry(NEGATIV, nichtUebernommen);
  return {
    entry: {
      kind: "vor.kv_meldung",
      payload: {
        kv_basis_cent: summe("ohneKrankengeld") + summe("mitKrankengeld"),
        ohne_krankengeld_cent: summe("ohneKrankengeld") || undefined,
        pv_cent: summe("pflege"),
        erstattet_cent: summe("erstattet") || undefined,
        erstattet_mit_krankengeld_cent: summe("erstattetMitKrankengeld") || undefined,
        zuschuss_cent: zuschuss || undefined,
      },
    },
    nichtUebernommen,
  };
}

function mapLohnersatz(beleg: XmlNode): Zuordnung {
  const summe = sumBy(findNodes(beleg, "Leistung"), (leistung) => cent(leistung, "Betrag"));
  if (summe < 0) return ohneEntry(NEGATIV);
  if (summe === 0) return ohneEntry("Die Bescheinigung enthält keinen Betrag.");
  return {
    entry: { kind: "est1a.lohnersatz", payload: { betrag_cent: summe, ausland: false } },
    nichtUebernommen: [],
  };
}

const BELEGARTEN: Record<string, { titel: string; person: string; map: (beleg: XmlNode, idnr: string) => Zuordnung }> =
  {
    VaSt_LStB: { titel: "Lohnsteuerbescheinigung", person: "Allgemein/IdNr", map: mapLstb },
    VaSt_KRV: {
      titel: "Kranken- und Pflegeversicherung",
      person: "BetroffenerFall/BetroffenePerson/NatPerson/IdNr",
      map: mapKrv,
    },
    // WHY: the benefit type can reveal health data and must not reach Class C
    VaSt_LErsL: { titel: "Lohnersatzleistung", person: "LeistungsEmpfaenger/IdNr", map: mapLohnersatz },
  };
const OHNE_ZUORDNUNG: Record<string, string> = {
  VaSt_RIE: "Beiträge zur Riester-Rente",
  VaSt_RUE: "Beiträge zur Rürup-Rente",
  VaSt_RBM: "Rentenbezugsmitteilung",
  VaSt_VWL: "Vermögenswirksame Leistungen",
  VaSt_FSA: "Freistellungsaufträge",
  VaSt_ZUS: "Zuschüsse zu Vorsorgeaufwendungen",
  VaSt_GDB: "Grad der Behinderung",
  VaSt_Pers1: STAMMDATEN,
  VaSt_Pers2: STAMMDATEN,
  VaSt_Pers3: STAMMDATEN,
};

export function belegTitel(belegart: string): string {
  return BELEGARTEN[belegart]?.titel ?? OHNE_ZUORDNUNG[belegart] ?? `Bescheinigung ${belegart}`;
}

export function mapBeleg(xml: string, idnr: string, jahr?: SupportedTaxYear): Beleg {
  const beleg = parseXml(xml);
  const titel = belegTitel(beleg.name);
  if (beleg.name === "VaSt_VWL" && jahr !== undefined) {
    const years = findNodes(beleg, "Meldejahr");
    const people = findNodes(beleg, "BetroffenePerson/IdNr");
    if (years.length === 1 && years[0]?.text === String(jahr) && people.length === 1 && people[0]?.text === idnr)
      return { titel, entry: null, grund: null, nichtUebernommen: [], sparzulagePruefen: true };
  }
  const zuordnung = BELEGARTEN[beleg.name];
  if (!zuordnung) return { titel, ...ohneEntry(null) };
  if (findText(beleg, zuordnung.person) !== idnr) return { titel, ...ohneEntry(ANDERE_PERSON) };
  return { titel, ...zuordnung.map(beleg, idnr) };
}
