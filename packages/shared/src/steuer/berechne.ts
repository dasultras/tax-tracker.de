import { createHash } from "node:crypto";
import { addMonths, differenceInCalendarMonths, getYear, parseISO, startOfMonth } from "date-fns";
import type { Entry } from "../contracts/entry";
import { staetteKiName, type Profile } from "../contracts/profile";
import { BERUF_PLACEHOLDER, type YearAngaben } from "../contracts/tax-year";
import { formatGermanDate } from "../german-date";
import { bufaPlzHinweis, bundeslandAusBufa, bundeslandAusPlz } from "./bundesland";
import type { RoundingMode } from "./felder";
import { arbeitsmittelGwg, JAHRESWERTE, type Jahreswerte, type SupportedTaxYear } from "./jahreswerte";
import { aktuelleAdresse, wohnortHinweis, findFahrtStrecke, type KalenderSumme } from "./kalender";

export type TaxEntry<K extends Entry["kind"] = Entry["kind"]> = Extract<Entry, { kind: K }> & { id: string };
// WHY: Revalidate saved PDFs when the ELSTER mapping changes, including effective religion months.
const EST_MAPPING_VERSION = 6;

type Arbeitsmittel = TaxEntry<"n.arbeitsmittel">;
export type TaxRef = { entryIds: string[] } | { profile: string } | { angabe: string };
export type ServerMeldung = { code: string; text: string; ref: TaxRef; klasse?: "B" };

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, child]) => [key, canonical(child)]),
    );
  }
  return value;
}

export function eingabenSha256(
  jahr: SupportedTaxYear,
  profile: Profile | null,
  angaben: YearAngaben,
  entries: readonly TaxEntry[],
  allArbeitsmittel: readonly Arbeitsmittel[],
  kalender: KalenderSumme,
): string {
  const content = (rows: readonly TaxEntry[]) =>
    rows
      .map(({ id, kind, titel, datum, payload }) => [id, kind, titel, datum ?? null, payload])
      .toSorted(([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
  const depreciation = allArbeitsmittel
    .toSorted((a, b) => a.id.localeCompare(b.id))
    .flatMap((entry) => {
      const effect = arbeitsmittelEffect(jahr, entry);
      return effect ? [{ id: entry.id, ...effect }] : [];
    });
  // WHY: employment and residence periods reach the ELSTER XML only through the kalender summary, the KI name never.
  const current = profile && aktuelleAdresse(profile.adressen);
  const elsterProfile = profile &&
    current && {
      ...profile,
      adressen: { ...current, von: undefined, bis: undefined, index: profile.adressen.indexOf(current) },
      staetten: profile.staetten.map(({ ki_name: _kiName, von: _von, bis: _bis, ...staette }) => staette),
    };
  const { ohneAbwesenheit: _ohneAbwesenheit, ...elsterKalender } = kalender;
  return createHash("sha256")
    .update(
      JSON.stringify(
        canonical([EST_MAPPING_VERSION, jahr, elsterProfile, angaben, content(entries), depreciation, elsterKalender]),
      ),
    )
    .digest("hex");
}

export function sumBy<T>(rows: readonly T[], value: (row: T) => number): number {
  return rows.reduce((sum, row) => sum + value(row), 0);
}

export function roundEuro(cent: number, mode: RoundingMode = "up"): number {
  return mode === "down" ? Math.floor(cent / 100) : Math.ceil(cent / 100);
}

export function krankengeldCent({ kv_basis_cent, ohne_krankengeld_cent }: TaxEntry<"vor.kv_meldung">["payload"]) {
  return kv_basis_cent - (ohne_krankengeld_cent ?? 0);
}

const LEISTUNGEN = {
  staking: "Staking",
  lending: "Lending",
  airdrop: "Airdrops",
  sonstige: "Sonstige Leistungen",
} as const satisfies Record<TaxEntry<"so.leistung">["payload"]["art"], string>;

// WHY: ERiC caps each Einz block (99 lines, Leist 2022: 15), so rows merge by the first key that fits
export function verdichten<T extends { id: string }>(
  rows: readonly T[],
  max: number,
  keys: ((row: T) => string)[],
): T[][] {
  if (rows.length <= max) return rows.map((row) => [row]);
  for (const key of [...keys, () => ""]) {
    const groups = [...Map.groupBy(rows, key).values()];
    if (groups.length <= max) return groups;
  }
  return [];
}

export function distributeRoundedEuros(cents: readonly number[], targetEuro: number): number[] {
  const base = cents.map((cent) => Math.floor(cent / 100));
  const diff = targetEuro - sumBy(base, (euro) => euro);
  if (diff <= 0) return base;
  const order = cents
    .map((cent, index) => ({ index, rem: ((cent % 100) + 100) % 100 }))
    .toSorted((a, b) => b.rem - a.rem || a.index - b.index);
  const result = [...base];
  for (let index = 0; index < diff && index < order.length; index++) {
    result[order[index]!.index]! += 1;
  }
  return result;
}

// WHY: BMF Entfernungspauschale Rz. 14 & 22: tax-free Sammelbeförderung yields no allowance; other transport consumes the 20 km tier first because the car has no cap.
export function commuteAmounts(
  { tage, km_pkw, km_oepnv }: { tage: number; km_pkw: number; km_oepnv: number },
  rates: Jahreswerte,
) {
  const longAmount = (distance: number) => tage * Math.max(0, distance - 20) * rates.entfernung_ab_21_km_cent;
  const distanceAmount = (distance: number) =>
    tage * Math.min(distance, 20) * rates.entfernung_bis_20_km_cent + longAmount(distance);
  const eligibleKm = km_pkw + km_oepnv;
  const other = distanceAmount(km_oepnv);
  const longOther = longAmount(km_oepnv);
  return {
    car: distanceAmount(eligibleKm) - other,
    other,
    longCar: longAmount(eligibleKm) - longOther,
    longOther,
  };
}

export function tripFare(payload: TaxEntry<"n.reise">["payload"]) {
  if (payload.firmenwagen) return { cent: 0 };
  if ("fahrtkosten_cent" in payload) return { cent: payload.fahrtkosten_cent };
  const rate = payload.fahrzeug === "pkw" ? 30 : 20;
  return { cent: payload.km_gefahren * rate, rate, km: payload.km_gefahren };
}

function afa(
  jahr: SupportedTaxYear,
  { datum, payload }: Pick<Arbeitsmittel, "datum" | "payload">,
): { cent: number; missingDuration: boolean } {
  const purchase = parseISO(datum);
  const purchaseYear = getYear(purchase);
  if (arbeitsmittelGwg(jahr, datum, payload).sofort) {
    return { cent: purchaseYear === jahr ? payload.betrag_cent : 0, missingDuration: false };
  }
  if (payload.nutzungsdauer_jahre === undefined) return { cent: 0, missingDuration: purchaseYear <= jahr };
  const totalMonths = payload.nutzungsdauer_jahre * 12;
  const elapsed = differenceInCalendarMonths(new Date(jahr, 0, 1), purchase);
  const before = Math.min(totalMonths, Math.max(0, elapsed));
  const after = Math.min(totalMonths, Math.max(0, elapsed + 12));
  return {
    cent:
      Math.round((payload.betrag_cent * after) / totalMonths) -
      Math.round((payload.betrag_cent * before) / totalMonths),
    missingDuration: false,
  };
}

export function arbeitsmittelEffect(jahr: SupportedTaxYear, entry: Extract<Entry, { kind: "n.arbeitsmittel" }>) {
  const { cent, missingDuration } = afa(jahr, entry);
  if (missingDuration) return { missingDuration };
  return cent ? { datum: entry.datum, titel: entry.titel, cent } : undefined;
}

export function berechne<P extends Profile | null>(
  jahr: SupportedTaxYear,
  profile: P,
  year: { angaben: YearAngaben },
  entries: readonly TaxEntry[],
  allArbeitsmittel: readonly Arbeitsmittel[],
  kalender: KalenderSumme,
) {
  const rates = JAHRESWERTE[jahr];
  const sorted = entries.toSorted((a, b) => (a.datum ?? "").localeCompare(b.datum ?? "") || a.id.localeCompare(b.id));
  const lstb = sorted.filter((entry) => entry.kind === "lstb");
  const keineFahrt = { von: `${jahr}-01-01`, bis: `${jahr}-01-01`, tage: 0 };
  const wege = sorted
    .filter((entry) => entry.kind === "n.wege")
    .map((entry) => ({
      ...entry,
      payload: {
        ...entry.payload,
        ...(findFahrtStrecke(kalender, entry.payload.staette_id, entry.payload.wohnort_id) ?? keineFahrt),
      },
    }))
    .toSorted(
      (a, b) =>
        a.payload.von.localeCompare(b.payload.von) ||
        a.payload.bis.localeCompare(b.payload.bis) ||
        a.id.localeCompare(b.id),
    );
  const homeoffice = sorted
    .filter((entry) => entry.kind === "n.homeoffice")
    .map((entry) => ({
      ...entry,
      payload: { ...entry.payload, tage: Math.min(kalender.homeofficeTage, rates.homeoffice_max_tage) },
    }));
  const equipmentEvaluated = allArbeitsmittel
    .toSorted((a, b) => a.datum.localeCompare(b.datum) || a.id.localeCompare(b.id))
    .map((entry) => ({ ...entry, ...afa(jahr, entry) }));
  const missingDuration = equipmentEvaluated.filter(({ missingDuration: missing }) => missing);
  const arbeitsmittel = equipmentEvaluated.filter(({ cent }) => cent !== 0);
  const berufsverband = sorted
    .filter((entry) => entry.kind === "n.berufsverband")
    .map((entry) => ({ ...entry, cent: entry.payload.betrag_cent }));
  const fortbildung = sorted
    .filter((entry) => entry.kind === "n.fortbildung")
    .map((entry) => {
      const cent = entry.payload.betrag_cent - (entry.payload.zuschuss_cent ?? 0);
      return { ...entry, cent: jahr >= 2026 ? cent : Math.max(0, cent) };
    });
  const sonstige = sorted
    .filter((entry) => entry.kind === "n.sonstige")
    .map((entry) => ({ ...entry, cent: entry.payload.betrag_cent }));
  const reisen = sorted
    .filter((entry) => entry.kind === "n.reise")
    .map((entry) => ({ ...entry, fare: tripFare(entry.payload) }));
  const verpflegung = sorted.filter((entry) => entry.kind === "n.verpflegung");
  const kapBescheinigungen = sorted.filter((entry) => entry.kind === "kap.bescheinigung");
  const kapOhneAbzug = sorted.filter((entry) => entry.kind === "kap.ohne_abzug");
  const soVerkaeufe = sorted
    .filter((entry) => entry.kind === "so.veraeusserung")
    .toSorted((a, b) => a.payload.veraeussert_am.localeCompare(b.payload.veraeussert_am) || a.id.localeCompare(b.id));
  const soZufluesse = sorted.filter((entry) => entry.kind === "so.leistung");
  const hoOhne = homeoffice.filter(({ payload }) => jahr >= 2023 && payload.kein_anderer_arbeitsplatz);
  const hoRegulaer = homeoffice.filter((entry) => !hoOhne.includes(entry));
  const hoTage = homeoffice[0]?.payload.tage ?? 0;
  const lStbCent = (key: keyof TaxEntry<"lstb">["payload"]) =>
    sumBy(lstb, ({ payload }) => {
      const value = payload[key];
      return typeof value === "number" ? value : 0;
    });
  const lohn = {
    bruttoCent: lStbCent("brutto_cent"),
    lohnsteuerCent: lStbCent("lohnsteuer_cent"),
    soliCent: lStbCent("soli_cent"),
    kistCent: lStbCent("kist_cent"),
  };

  const fehler: ServerMeldung[] = [];
  const hinweise: ServerMeldung[] = [];
  const religionChanges = (profile?.religion ?? []).toSorted((a, b) => a.ab.localeCompare(b.ab));
  // The first row records existing membership. Later changes take effect together next month, last one wins.
  const effectiveReligion = religionChanges.map(({ ab, code }, index) => {
    const month = startOfMonth(parseISO(ab));
    return { date: index === 0 ? month : addMonths(month, 1), code };
  });
  const religion = Array.from(
    { length: 12 },
    (_, month) => effectiveReligion.findLast(({ date }) => date <= new Date(jahr, month, 1))?.code ?? "11",
  );

  const kistOutside = sorted.filter((entry) => entry.kind === "sa.kirchensteuer");
  const paidKist = kistOutside.filter(({ payload }) => payload.richtung === "gezahlt" && payload.betrag_cent > 0);
  const kistPaidRows = [
    ...lstb
      .filter(({ payload }) => payload.kist_cent > 0)
      .map(({ id, titel, payload }) => ({ id, titel, cent: payload.kist_cent })),
    ...paidKist.map(({ id, titel, payload }) => ({ id, titel, cent: payload.betrag_cent })),
  ];
  const kistRefunds = kistOutside.filter(({ payload }) => payload.richtung === "erstattet" && payload.betrag_cent > 0);
  const kistGezahltCent = sumBy(kistPaidRows, ({ cent }) => cent);
  const kistErstattetCent = sumBy(kistRefunds, ({ payload }) => payload.betrag_cent);
  const kistErstattungsueberhangCent = Math.max(0, kistErstattetCent - kistGezahltCent);
  const spenden = sorted.filter((entry) => entry.kind === "sa.spende");
  const kvMeldungen = sorted.filter((entry) => entry.kind === "vor.kv_meldung");
  const versicherungen = sorted.filter((entry) => entry.kind === "vor.versicherung");
  const lohnersatz = sorted.filter((entry) => entry.kind === "est1a.lohnersatz");
  const lohnersatzCent = sumBy(lohnersatz, ({ payload }) => payload.betrag_cent);
  const fremderLohnersatz = lohnersatz.filter(({ datum }) => datum && getYear(parseISO(datum)) !== jahr);

  if (paidKist.length && lohn.kistCent > 0)
    hinweise.push({
      code: "sa-kirchensteuer-doppelt",
      text: "Die Kirchensteuer aus der Lohnsteuerbescheinigung wird automatisch übernommen. Erfasse hier nur zusätzlich gezahlte Kirchensteuer.",
      ref: { entryIds: kistPaidRows.map(({ id }) => id) },
    });
  if (kistErstattungsueberhangCent > 0)
    hinweise.push({
      code: "sa-kirchensteuer-erstattungsueberhang",
      text: "Die Kirchensteuererstattungen übersteigen die Zahlungen. Der Überhang erhöht den Gesamtbetrag der Einkünfte (§ 10 Abs. 4b Satz 3 EStG).",
      ref: { entryIds: [...kistPaidRows, ...kistRefunds].map(({ id }) => id) },
    });
  const kvRef = {
    entryIds: [...lstb.filter(({ payload }) => payload.kv_an_cent > 0), ...kvMeldungen].map(({ id }) => id),
  };
  if (kvMeldungen.length && lStbCent("kv_an_cent") > 0)
    hinweise.push({
      code: "vor-kv-doppelt",
      text: "KV- und PV-Beiträge aus der Lohnsteuerbescheinigung werden automatisch übernommen. Erfasse in der Kassenmeldung nur Beiträge außerhalb der Bescheinigung.",
      ref: kvRef,
    });
  if (fremderLohnersatz.length)
    fehler.push({
      code: "lohnersatz-jahr",
      text: "Das Datum der Lohnersatzleistung muss im gewählten Steuerjahr liegen.",
      ref: { entryIds: fremderLohnersatz.map(({ id }) => id) },
    });
  if (year.angaben.beruf === BERUF_PLACEHOLDER)
    fehler.push({
      code: "beruf-fehlt",
      text: "Dein Beruf fehlt. Ergänze ihn in den Jahresangaben.",
      ref: { angabe: "beruf" },
    });
  if (year.angaben.ergaenzend !== "keine" && !year.angaben.ergaenzend_text) {
    fehler.push({
      code: "ergaenzend-text",
      text: "Ergänze zu den ergänzenden Angaben eine Erläuterung.",
      ref: { angabe: "ergaenzend_text" },
    });
  }
  const invalidClasses = lstb.filter(({ payload }) => [3, 4, 5].includes(payload.steuerklasse));
  const singleParentClasses = lstb.filter(({ payload }) => payload.steuerklasse === 2);
  const badDistance = wege.filter(
    ({ payload: { km, km_pkw, km_sammel, km_oepnv } }) => km !== km_pkw + km_sammel + km_oepnv,
  );
  const doppelteWege = wege.filter(({ id, payload }) =>
    wege.some(
      (other) =>
        other.id !== id &&
        other.payload.staette_id === payload.staette_id &&
        other.payload.wohnort_id === payload.wohnort_id,
    ),
  );
  const ohneFahrtage = wege.filter(({ payload }) => payload.tage === 0);
  const missingStaetten = profile
    ? wege.filter(({ payload }) => !profile.staetten.some(({ id }) => id === payload.staette_id))
    : [];
  const missingStaettenIds = new Set(missingStaetten.map(({ id }) => id));
  const missingHomes = profile
    ? wege.filter(({ payload }) => !profile.adressen.some(({ id }) => id === payload.wohnort_id))
    : [];
  if (missingHomes.length)
    fehler.push({
      code: "wohnort",
      klasse: "B",
      text: "Der Wohnort für diesen Arbeitsweg fehlt im Profil.",
      ref: { entryIds: missingHomes.map(({ id }) => id) },
    });
  if (badDistance.length)
    fehler.push({
      code: "wege-km",
      text: "Die Teilstrecken ergeben zusammen nicht die gesamte Entfernung.",
      ref: { entryIds: badDistance.map(({ id }) => id) },
    });
  if (doppelteWege.length)
    fehler.push({
      code: "wege-doppelt",
      text: "Je Wohnort und Tätigkeitsstätte ist nur ein Arbeitsweg möglich. Die Fahrtage kommen aus dem Kalender. Wechselnde Verkehrsmittel auf derselben Strecke kann Tax-Tracker noch nicht nach Tagen aufteilen.",
      ref: { entryIds: doppelteWege.map(({ id }) => id) },
    });
  if (ohneFahrtage.length)
    fehler.push({
      code: "wege-ohne-fahrtage",
      text: "Für diesen Arbeitsweg stehen im Kalender keine Fahrtage. Trag sie im Kalender ein.",
      ref: { entryIds: ohneFahrtage.map(({ id }) => id) },
    });
  if (homeoffice.length && !hoTage)
    fehler.push({
      code: "homeoffice-ohne-tage",
      text: "Für den Homeoffice-Eintrag stehen im Kalender keine Homeoffice-Tage. Trag sie im Kalender ein.",
      ref: { entryIds: homeoffice.map(({ id }) => id) },
    });
  if (homeoffice.length > 1)
    fehler.push({
      code: "homeoffice-doppelt",
      text: "Es ist nur ein Homeoffice-Eintrag je Jahr möglich. Die Homeoffice-Tage kommen aus dem Kalender.",
      ref: { entryIds: homeoffice.map(({ id }) => id) },
    });
  const missingHome = wohnortHinweis(kalender);
  if (missingHome)
    hinweise.push({
      code: "kalender-wohnort",
      klasse: "B",
      text: missingHome,
      ref: { profile: "adressen" },
    });
  for (const route of kalender.strecken) {
    const { staette_id: staetteId, wohnort_id, von, bis, tage } = route;
    if (wege.some(({ payload }) => payload.staette_id === staetteId && payload.wohnort_id === wohnort_id)) continue;
    const period = kalender.strecken.some((other) => other !== route && other.staette_id === staetteId)
      ? ` (${formatGermanDate(von)?.slice(0, 6)}–${formatGermanDate(bis)?.slice(0, 6)})`
      : "";
    const index = profile?.staetten.findIndex(({ id }) => id === staetteId) ?? -1;
    const name = index >= 0 && profile ? `zu „${staetteKiName(profile.staetten[index]!, index)}“ ` : "";
    hinweise.push({
      code: "kalender-fahrten",
      text: `Laut Kalender fährst du an ${tage} Tagen ${name}zur Arbeit${period}. Leg dafür einen Arbeitsweg an, damit sie zählen.`,
      ref: { entryIds: [] },
    });
  }
  if (kalender.homeofficeTage > 0 && !homeoffice.length)
    hinweise.push({
      code: "kalender-homeoffice",
      text: `Laut Kalender arbeitest du an ${kalender.homeofficeTage} Tagen im Homeoffice. Leg einen Homeoffice-Eintrag an, damit sie zählen.`,
      ref: { entryIds: [] },
    });
  if (kalender.ohneAbwesenheit)
    hinweise.push({
      code: "kalender-ohne-abwesenheit",
      text: `Im Kalender steht für ${jahr} weder Urlaub noch Krankheit. Stimmt das? An solchen Tagen zählt weder Fahrt noch Homeoffice.`,
      ref: { entryIds: [] },
    });
  if (missingDuration.length)
    fehler.push({
      code: "arbeitsmittel-nutzungsdauer",
      text: "Für Arbeitsmittel über 800 € netto fehlt die Nutzungsdauer in Jahren.",
      ref: { entryIds: missingDuration.map(({ id }) => id) },
    });
  if (invalidClasses.length)
    hinweise.push({
      code: "steuerklasse",
      text: "Die Steuerklasse 3, 4 oder 5 passt üblicherweise nicht zur Einzelveranlagung einer ledigen Person. Eine Zusammenveranlagung unterstützt Tax-Tracker nicht.",
      ref: { entryIds: invalidClasses.map(({ id }) => id) },
    });
  if (singleParentClasses.length)
    hinweise.push({
      code: "steuerklasse-2",
      text: "Zur Steuerklasse 2 gehört der Entlastungsbetrag für Alleinerziehende. Er wird in der Anlage Kind beantragt. Die unterstützt Tax-Tracker noch nicht, deshalb fehlt er in der Erklärung.",
      ref: { entryIds: singleParentClasses.map(({ id }) => id) },
    });
  if (profile) {
    if (profile.person.geburtsdatum > `${jahr}-12-31`)
      fehler.push({
        code: "geburtsdatum-zukunft",
        klasse: "B",
        text: "Das Geburtsdatum liegt nach dem gewählten Steuerjahr. Prüfe das Geburtsdatum im Profil.",
        ref: { profile: "person.geburtsdatum" },
      });
    const address = aktuelleAdresse(profile.adressen)!;
    if (address.staat !== undefined)
      hinweise.push({
        code: "adresse-ausland",
        klasse: "B",
        text: "Im Profil ist ein Wohnsitz im Ausland hinterlegt. Tax-Tracker erstellt eine Erklärung für unbeschränkt Steuerpflichtige (ESt 1 A) – prüfe, ob unbeschränkte Steuerpflicht vorliegt (§ 1 Abs. 1 oder Abs. 3 EStG).",
        ref: { profile: `adressen.${profile.adressen.indexOf(address)}.staat` },
      });

    const plzLand = !address.staat && bundeslandAusPlz(address.plz);
    const bufaLand = bundeslandAusBufa(profile.bufa);
    if (plzLand && bufaLand && plzLand !== bufaLand)
      hinweise.push({
        code: "bufa-plz-bundesland",
        klasse: "B",
        text: bufaPlzHinweis,
        ref: { profile: "bufa" },
      });

    const kistPflicht = religion.some((code) => code !== "11");
    const ganzjaehrig = religion.every((code) => code !== "11");
    if (!kistPflicht && lohn.kistCent > 0)
      hinweise.push({
        code: "religion-kist",
        klasse: "B",
        text: "Die Lohnsteuerbescheinigung enthält Kirchensteuer. Prüfe die Religionsangaben für dieses Jahr.",
        ref: { profile: "religion" },
      });
    if (ganzjaehrig && lohn.lohnsteuerCent > 0 && lohn.kistCent === 0)
      hinweise.push({
        code: "religion-kist-fehlt",
        klasse: "B",
        text: "Laut Profil besteht für dieses Jahr Kirchensteuerpflicht, die Lohnsteuerbescheinigung enthält aber keine Kirchensteuer. Prüfe Zeile 6 der Bescheinigung und deine Religionsangaben.",
        ref: { profile: "religion" },
      });
    if (
      kistPflicht &&
      !year.angaben.antraege.kist_kap &&
      kapBescheinigungen.some(({ payload }) => payload.kapest_cent > 0 && payload.kist_cent === 0)
    )
      hinweise.push({
        code: "kap-kist-antrag",
        klasse: "B",
        text: ganzjaehrig
          ? "Mindestens eine Steuerbescheinigung weist Kapitalertragsteuer ohne Kirchensteuer aus. Bei Kirchensteuerpflicht (z. B. mit Sperrvermerk) ist die Festsetzung der Kirchensteuer auf Kapitalerträge erforderlich (§ 51a Abs. 2d EStG)."
          : "Mindestens eine Steuerbescheinigung weist Kapitalertragsteuer ohne Kirchensteuer aus. Sofern die Erträge in Monaten mit Kirchensteuerpflicht zugeflossen sind, ist die Festsetzung der Kirchensteuer auf Kapitalerträge erforderlich (§ 51a Abs. 2d EStG).",
        ref: { angabe: "antraege.kist_kap" },
      });
    if (!kistPflicht && kapBescheinigungen.some(({ payload }) => payload.kist_cent > 0))
      hinweise.push({
        code: "religion-kap-kist",
        klasse: "B",
        text: "Mindestens eine Steuerbescheinigung enthält Kirchensteuer. Prüfe die Religionsangaben für dieses Jahr oder nutze die Überprüfung des Steuereinbehalts.",
        ref: { profile: "religion" },
      });
    if (!kistPflicht && year.angaben.antraege.kist_kap)
      hinweise.push({
        code: "kap-kist-antrag-ohne-pflicht",
        klasse: "B",
        text: "Die Festsetzung der Kirchensteuer auf Kapitalerträge ist angehakt, laut Profil besteht für dieses Jahr aber keine Kirchensteuerpflicht. Prüfe Antrag und Religionsangaben.",
        ref: { angabe: "antraege.kist_kap" },
      });
  }
  if (missingStaetten.length)
    fehler.push({
      code: "taetigkeitsstaette",
      text: "Mindestens eine Fahrt verweist auf eine fehlende Tätigkeitsstätte.",
      ref: { entryIds: missingStaetten.map(({ id }) => id) },
    });
  const kapErtraegeCent = sumBy([...kapBescheinigungen, ...kapOhneAbzug], ({ payload }) => payload.ertraege_cent);
  const bescheinigtCent = sumBy(kapBescheinigungen, ({ payload }) => payload.ertraege_cent);
  const sparerPbBescheinigtCent = sumBy(kapBescheinigungen, ({ payload }) => payload.sparer_pb_cent);
  const sparerPbNichtErklaertCent = year.angaben.kap.sparer_pb_nicht_erklaert_cent ?? 0;
  const sparerPbCent = sparerPbBescheinigtCent + sparerPbNichtErklaertCent;
  const auslSteuer = [...kapBescheinigungen, ...kapOhneAbzug].filter(({ payload }) => payload.ausl_st_offen_cent);
  const auslSteuerOffenCent = sumBy(auslSteuer, ({ payload }) => payload.ausl_st_offen_cent ?? 0);
  const auslSteuerUeber25 = auslSteuer.filter(
    ({ payload }) =>
      (payload.ausl_st_offen_cent ?? 0) > 0 && (payload.ausl_st_offen_cent ?? 0) * 4 > payload.ertraege_cent,
  );
  const kapRef: TaxRef = kapBescheinigungen.length
    ? { entryIds: kapBescheinigungen.map(({ id }) => id) }
    : { angabe: "kap.sparer_pb_nicht_erklaert_cent" };
  if (jahr >= 2026 && soVerkaeufe.length && year.angaben.krypto_ausserhalb_frist_cent === undefined)
    fehler.push({
      code: "krypto-ausserhalb-frist",
      text: "Ergänze in der Web-App unter Jahresangaben die Summe der Verkaufspreise für Kryptowerte, die du länger als ein Jahr gehalten hast. Gab es keine solchen Verkäufe, trage 0 € ein.",
      ref: { angabe: "krypto_ausserhalb_frist_cent" },
    });
  const fremdesJahr = soVerkaeufe.filter(({ payload }) => getYear(parseISO(payload.veraeussert_am)) !== jahr);
  const fremdesLeistungsJahr = soZufluesse.filter(
    ({ datum }) => datum !== undefined && getYear(parseISO(datum)) !== jahr,
  );
  if (bescheinigtCent > 0 && !year.angaben.kap.guenstiger && !year.angaben.kap.ueberpruefung)
    fehler.push({
      code: "kap-antrag",
      text: "Für Kapitalerträge mit Steuerabzug brauchst du die Günstigerprüfung oder die Überprüfung des Steuereinbehalts.",
      ref: { angabe: "kap" },
    });
  if (year.angaben.kap.ueberpruefung && kapBescheinigungen.length === 0)
    fehler.push({
      code: "kap-ueberpruefung-ohne-bescheinigung",
      text: "Für die Überprüfung des Steuereinbehalts brauchst du mindestens eine Jahressteuerbescheinigung.",
      ref: { angabe: "kap.ueberpruefung" },
    });
  if (year.angaben.kap.guenstiger && sparerPbNichtErklaertCent > 0)
    fehler.push({
      code: "kap-guenstiger-sppb-nicht-erklaert",
      text: "Bei der Günstigerprüfung müssen alle Kapitalerträge erklärt werden – der Sparer-Pauschbetrag für nicht erklärte Kapitalerträge muss 0 € sein.",
      ref: { angabe: "kap.sparer_pb_nicht_erklaert_cent" },
    });
  if (sparerPbCent > rates.sparer_pauschbetrag_cent)
    hinweise.push({
      code: "sparer-pauschbetrag",
      text: `Die genutzten Sparer-Pauschbeträge übersteigen zusammen ${(rates.sparer_pauschbetrag_cent / 100).toLocaleString("de-DE")} €. Prüfe deine Freistellungsaufträge.`,
      ref: kapRef,
    });
  if (sparerPbBescheinigtCent > bescheinigtCent)
    hinweise.push({
      code: "sparer-pauschbetrag-ertraege",
      text: "Der genutzte Sparer-Pauschbetrag ist höher als die bescheinigten Kapitalerträge.",
      ref: kapRef,
    });
  // WHY: § 32d Abs. 5 EStG caps the creditable foreign tax at 25 % of each taxable capital income item
  if (auslSteuerUeber25.length)
    hinweise.push({
      code: "kap-auslaendische-steuer",
      text: "Die anrechenbaren ausländischen Steuern liegen bei mindestens einem Eintrag über 25 % der Kapitalerträge. Prüfe die Beträge.",
      ref: { entryIds: auslSteuerUeber25.map(({ id }) => id) },
    });
  if (fremdesJahr.length)
    fehler.push({
      code: "so-jahr",
      text: "Der Verkauf oder Tausch muss im gewählten Steuerjahr liegen.",
      ref: { entryIds: fremdesJahr.map(({ id }) => id) },
    });
  if (fremdesLeistungsJahr.length)
    fehler.push({
      code: "so-leistung-jahr",
      text: "Das Zuflussdatum der Leistung muss im gewählten Steuerjahr liegen.",
      ref: { entryIds: fremdesLeistungsJahr.map(({ id }) => id) },
    });
  for (const { id } of sorted.filter((entry) => entry.kind === "offen")) {
    hinweise.push({ code: "offen", text: "Eintrag ohne Zuordnung.", ref: { entryIds: [id] } });
  }

  const commute = wege.map(({ payload }) => commuteAmounts(payload, rates));
  const car = sumBy(commute, (part) => part.car);
  const other = Math.min(
    rates.entfernung_hoechstbetrag_cent,
    sumBy(commute, (part) => part.other),
  );
  const actualTransit = sumBy(wege, ({ payload }) => payload.oepnv_kosten_cent ?? 0);
  const erstattungWege = lStbCent("ag_fahrt_stfrei_cent") + lStbCent("ag_fahrt_pausch_cent");
  const reiseKosten = sumBy(
    reisen,
    ({ fare, payload }) => fare.cent + (payload.uebernachtung_cent ?? 0) + (payload.reisenebenkosten_cent ?? 0),
  );
  const reiseErsatz = sumBy(reisen, ({ payload }) => payload.erstattung_cent ?? 0);
  const werbungskosten = {
    wegeCent: Math.max(0, Math.max(car + other, actualTransit) - erstattungWege),
    homeofficeCent: hoTage * rates.homeoffice_tag_cent,
    arbeitsmittelCent: sumBy(arbeitsmittel, ({ cent }) => cent),
    berufsverbandCent: sumBy(berufsverband, ({ cent }) => cent),
    fortbildungCent: sumBy(fortbildung, ({ cent }) => cent),
    reisenCent: Math.max(0, reiseKosten - reiseErsatz),
    verpflegungCent: Math.max(
      0,
      sumBy(
        verpflegung,
        ({ payload }) =>
          (payload.tage_8h + payload.tage_anab) * rates.verpflegung_8h_cent +
          payload.tage_24h * rates.verpflegung_24h_cent -
          (payload.kuerzung_cent ?? 0) -
          (payload.erstattung_cent ?? 0),
      ),
    ),
    sonstigeCent: sumBy(sonstige, ({ cent }) => cent),
  };
  const werbungskostenCent = sumBy(Object.values(werbungskosten), (cent) => cent);
  const pauschbetragCent = rates.an_pauschbetrag_cent;
  const gewerkschaftCent =
    jahr >= 2026 ? sumBy(berufsverband, ({ payload, cent }) => (payload.gewerkschaft ? cent : 0)) : 0;
  const ueberPauschbetragCent = Math.max(gewerkschaftCent, werbungskostenCent - pauschbetragCent);
  const mobilitaetsantrag = wege.some(({ payload }) => payload.km_pkw + payload.km_oepnv >= 21);
  const abKm21Cent = Math.max(
    0,
    sumBy(commute, ({ longCar }) => longCar) +
      Math.min(
        other,
        sumBy(commute, ({ longOther }) => longOther),
      ) -
      erstattungWege,
  );
  const soGewinnCent = sumBy(
    soVerkaeufe,
    ({ payload }) => payload.erloes_cent - payload.anschaffung_cent - payload.wk_cent,
  );
  const saleGroups = verdichten(soVerkaeufe, 99, [
    ({ payload }) => `${payload.plattform}\n${payload.asset}`,
    ({ payload }) => payload.plattform,
  ]);
  const saleEuros = distributeRoundedEuros(
    saleGroups.map((rows) =>
      sumBy(rows, ({ payload }) => payload.erloes_cent - payload.anschaffung_cent - payload.wk_cent),
    ),
    Math.floor(soGewinnCent / 100),
  );
  const soVeraeusserungen = saleGroups.map((rows, index) => {
    const { payload } = rows[0]!;
    const kostenCent = sumBy(rows, (row) => row.payload.anschaffung_cent);
    const wkCent = sumBy(rows, (row) => row.payload.wk_cent);
    const gewinn = saleEuros[index]!;
    let kosten = Math.floor(kostenCent / 100);
    let wk = Math.floor(wkCent / 100);
    let erloes = kosten + wk + gewinn;
    if (erloes < 0) {
      if (kostenCent === 0 && wkCent > 0) wk += -erloes;
      else kosten += -erloes;
      erloes = 0;
    }
    const asset = rows.every((row) => row.payload.asset === payload.asset) ? payload.asset : "Kryptowerte";
    const plattform =
      jahr < 2026 && rows.every((row) => row.payload.plattform === payload.plattform) ? ` (${payload.plattform})` : "";
    return {
      rows,
      text: `${asset}${plattform}${rows.length > 1 ? `, ${rows.length} Veräußerungen` : ""}`.slice(0, 999),
      erloes,
      kosten,
      wk,
      gewinn,
    };
  });
  const soLeistungEinnahmenCent = sumBy(soZufluesse, ({ payload }) => payload.betrag_cent);
  const soLeistungWkCent = sumBy(soZufluesse, ({ payload }) => payload.wk_cent ?? 0);
  const soEinkuenfteCent = soLeistungEinnahmenCent - soLeistungWkCent;
  const leistungEinnahmenEuro = Math.floor(soLeistungEinnahmenCent / 100);
  const soLeistungWk = leistungEinnahmenEuro - Math.floor(soEinkuenfteCent / 100);
  const leistungGroups = verdichten(soZufluesse, jahr === 2022 ? 15 : 99, [({ payload }) => payload.art]);
  const leistungEuros = distributeRoundedEuros(
    leistungGroups.map((rows) => sumBy(rows, ({ payload }) => payload.betrag_cent)),
    leistungEinnahmenEuro,
  );
  const leistungWkEuros = distributeRoundedEuros(
    leistungGroups.map((rows) => sumBy(rows, ({ payload }) => payload.wk_cent ?? 0)),
    soLeistungWk,
  );
  const allSoLeistungen = leistungGroups.map((rows, index) => {
    const first = rows[0]!;
    const art = rows.every(({ payload }) => payload.art === first.payload.art)
      ? LEISTUNGEN[first.payload.art]
      : "Leistungen aus Kryptowerten";
    return {
      rows,
      text: rows.length === 1 ? first.titel : `${art}, ${rows.length} Zuflüsse`,
      euro: leistungEuros[index]!,
      ...(jahr >= 2026 && { wk: leistungWkEuros[index]! }),
    };
  });
  const nonZeroSoLeistungen = allSoLeistungen.filter(({ euro, wk }) => euro !== 0 || wk);
  // WHY: ERiC requires an explicit 0-euro Einz row and E0305101=0 when § 22 Nr. 3 has expenses without income (196, 101300030, 101300053)
  const soLeistungen = nonZeroSoLeistungen.length
    ? nonZeroSoLeistungen
    : soLeistungWk > 0
      ? allSoLeistungen.slice(0, 1)
      : [];
  // WHY: § 101 sentence 3 tests actual expenses against the allowance, independently of § 9a sentence 3.
  const maxPraemieCent = Math.round(
    (Math.min(Math.max(0, werbungskostenCent - pauschbetragCent), abKm21Cent, rates.grundfreibetrag_cent) *
      rates.mobilitaetspraemie_pct) /
      100,
  );

  const kvErstattetCent = sumBy(kvMeldungen, ({ payload }) => payload.erstattet_cent ?? 0);
  const kvErstattetMitKrankengeldCent = sumBy(
    kvMeldungen,
    ({ payload }) => payload.erstattet_mit_krankengeld_cent ?? 0,
  );
  const kvMitKrankengeldCent =
    lStbCent("kv_an_cent") +
    sumBy(kvMeldungen, ({ payload }) => krankengeldCent(payload)) -
    kvErstattetMitKrankengeldCent;
  const kvPvSaldoCent =
    kvMitKrankengeldCent -
    Math.round((kvMitKrankengeldCent * 4) / 100) +
    lStbCent("pv_an_cent") +
    sumBy(
      kvMeldungen,
      ({ payload }) => (payload.ohne_krankengeld_cent ?? 0) + payload.pv_cent - (payload.zuschuss_cent ?? 0),
    ) -
    (kvErstattetCent - kvErstattetMitKrankengeldCent) -
    lStbCent("kv_zuschuss_24a_cent") -
    lStbCent("kv_zuschuss_24c_cent");
  if (kvErstattetCent > 0 && kvPvSaldoCent < 0)
    hinweise.push({
      code: "vor-kv-erstattungsueberhang",
      text: "Die Erstattungen zur Kranken- und Pflegeversicherung übersteigen die Beiträge. Der Überhang erhöht den Gesamtbetrag der Einkünfte (§ 10 Abs. 4b Satz 3 EStG).",
      ref: kvRef,
    });
  const basisKvPvCent = Math.max(0, kvPvSaldoCent);
  const rvAgCent = lStbCent("rv_ag_cent");
  const altersvorsorgeCent = Math.max(
    0,
    Math.round(
      (Math.min(lStbCent("rv_an_cent") + rvAgCent, rates.altersvorsorge_hoechstbetrag_cent) *
        rates.altersvorsorge_pct) /
        100,
    ) - rvAgCent,
  );
  const sonstigeVorsorgeCent =
    lStbCent("av_an_cent") +
    sumBy(versicherungen, ({ payload }) => payload.betrag_cent) +
    sumBy(kvMeldungen, ({ payload }) => payload.wahl_cent ?? 0);
  // WHY: § 10 Abs. 4 S. 2 EStG sets 1.900 € with tax-free employer/public contributions, 2.800 € for self-payers (e.g. KVdS)
  const hasSteuerfreierZuschuss =
    lStbCent("kv_an_cent") > 0 ||
    lStbCent("kv_zuschuss_24a_cent") > 0 ||
    lStbCent("kv_zuschuss_24b_cent") > 0 ||
    lStbCent("kv_zuschuss_24c_cent") > 0 ||
    sumBy(kvMeldungen, ({ payload }) => payload.zuschuss_cent ?? 0) > 0;
  const hoechstbetragCent = hasSteuerfreierZuschuss ? 190_000 : 280_000;
  const so23SteuerpflichtigCent = soGewinnCent >= rates.freigrenze_23_cent ? soGewinnCent : 0;
  const so22SteuerpflichtigCent = soEinkuenfteCent >= rates.freigrenze_22_nr3_cent ? soEinkuenfteCent : 0;
  const pflichtgrenzeCent = 41_000;
  const soSteuerpflichtigCent = so23SteuerpflichtigCent + so22SteuerpflichtigCent;
  const benefitsAboveLimit = lohnersatzCent > pflichtgrenzeCent;
  const otherIncomeAboveLimit = soSteuerpflichtigCent > pflichtgrenzeCent;
  const untaxedKapNetCent =
    sumBy(kapOhneAbzug, ({ payload }) => payload.ertraege_cent - (payload.verlust_sonst_cent ?? 0)) -
    Math.min(
      sumBy(kapOhneAbzug, ({ payload }) => payload.aktien_gewinn_cent ?? 0),
      sumBy(kapOhneAbzug, ({ payload }) => payload.verlust_aktien_cent ?? 0),
    );
  const pflichtGruende = [
    {
      zutreffend: lstb.some(({ payload }) => payload.steuerklasse === 6),
      code: "steuerklasse-6",
      text: "Arbeitslohn mit Steuerklasse VI",
      norm: "§ 46 Abs. 2 Nr. 2 EStG",
    },
    {
      // WHY: for VZ 2022–2025 § 46 Abs. 2 Nr. 3 triggers whenever the payroll Mindestvorsorgepauschale exceeds deductible KV/PV
      zutreffend:
        jahr <= 2025 &&
        lstb.length > 0 &&
        lStbCent("kv_an_cent") === 0 &&
        lohn.bruttoCent > rates.pflicht_lohngrenze_cent,
      code: "mindestvorsorgepauschale",
      text: "Keine KV-Beiträge auf der Lohnsteuerbescheinigung über der Lohngrenze – Mindestvorsorgepauschale wahrscheinlich (Pflicht prüfen)",
      norm: "§ 46 Abs. 2 Nr. 3 EStG",
    },
    {
      zutreffend:
        jahr >= 2026 && kvErstattetCent > pflichtgrenzeCent && lohn.bruttoCent > rates.pflicht_lohngrenze_cent,
      code: "kv-pv-erstattung",
      text: "Erstattete Kranken- und Pflegeversicherungsbeiträge über 410 € und Arbeitslohn über der gesetzlichen Schwelle",
      norm: "§ 46 Abs. 2 Nr. 3 EStG",
    },
    {
      zutreffend: year.angaben.elstam_freibetrag && lohn.bruttoCent > rates.pflicht_lohngrenze_cent,
      code: "elstam-freibetrag",
      text: "ELStAM-Freibetrag und Arbeitslohn über der gesetzlichen Schwelle",
      norm: "§ 46 Abs. 2 Nr. 4 EStG",
    },
    {
      zutreffend: lstb.length > 0 && benefitsAboveLimit,
      code: "lohnersatz",
      text: "Lohnersatzleistungen über 410 €",
      norm: "§ 46 Abs. 2 Nr. 1 EStG",
    },
    {
      zutreffend: lstb.length > 0 && otherIncomeAboveLimit,
      code: "nebeneinkuenfte",
      text: "Steuerpflichtige sonstige Einkünfte über 410 €",
      norm: "§ 46 Abs. 2 Nr. 1 EStG",
    },
    {
      zutreffend: lstb.length === 0 && soSteuerpflichtigCent > rates.grundfreibetrag_cent,
      code: "grundfreibetrag",
      text: "Einkünfte ohne Arbeitslohn über dem Grundfreibetrag",
      norm: "§ 56 Satz 1 Nr. 2 Buchst. a EStDV",
    },
    {
      zutreffend: untaxedKapNetCent > 0,
      code: "kap-ohne-abzug",
      text: "Positive Kapitalerträge ohne deutschen Steuerabzug",
      norm: "§ 32d Abs. 3 Satz 3 EStG",
    },
    {
      zutreffend: Boolean(year.angaben.antraege.kist_kap),
      code: "kist-kap",
      text: "Festsetzung der Kirchensteuer auf Kapitalerträge beantragt (bei Sperrvermerk Pflicht)",
      norm: "§ 51a Abs. 2d EStG",
    },
    {
      zutreffend: year.angaben.verlust.vortrag_festgestellt,
      code: "verlustvortrag",
      text: "Verbleibender Verlustvortrag aus dem Vorjahr festgestellt",
      norm: "§ 56 Satz 2 EStDV",
    },
  ].flatMap(({ zutreffend, ...grund }) => (zutreffend ? [grund] : []));
  const pflicht = pflichtGruende.length > 0;
  const veranlagung = {
    art: pflicht ? ("pflicht" as const) : ("antrag" as const),
    gruende: pflichtGruende,
    frist: pflicht ? rates.frist_pflicht : rates.frist_antrag,
    ...(!pflicht && lstb.length === 0 && (benefitsAboveLimit || otherIncomeAboveLimit)
      ? {
          hinweis: `Noch kein Arbeitslohn erfasst. Mit Arbeitslohn wäre die Abgabe Pflicht, Frist ${formatGermanDate(rates.frist_pflicht)}.`,
        }
      : {}),
    // WHY: 31 December 2033 falls on Saturday (§ 108 Abs. 3 AO).
    festsetzungBis: pflicht ? (jahr === 2026 ? "2034-01-02" : `${jahr + 7}-12-31`) : rates.frist_antrag,
  };

  return {
    eingaben: {
      profile,
      angaben: year.angaben,
      lstb,
      religion,
      kistPaidRows,
      kistRefunds,
      spenden,
      kvMeldungen,
      versicherungen,
      lohnersatz,
      wege: wege.filter(({ id }) => !missingStaettenIds.has(id)),
      hoRegulaer,
      hoOhne,
      arbeitsmittel,
      berufsverband,
      fortbildung,
      reisen,
      verpflegung,
      sonstige,
      mobilitaetsantrag,
      kapBescheinigungen,
      kapOhneAbzug,
      soVeraeusserungen,
      soLeistungen,
      soZufluesse,
      soLeistungWk,
    },
    vorschau: {
      lohn,
      werbungskosten,
      werbungskostenCent,
      pauschbetragCent,
      sa: {
        kistGezahltCent,
        kistErstattetCent,
        kistErstattungsueberhangCent,
        spendenGemeinnuetzigCent: sumBy(
          spenden.filter(({ payload }) => payload.empfaenger_art === "gemeinnuetzig"),
          ({ payload }) => payload.betrag_cent,
        ),
        spendenParteiCent: sumBy(
          spenden.filter(({ payload }) => payload.empfaenger_art === "partei"),
          ({ payload }) => payload.betrag_cent,
        ),
      },
      vor: {
        altersvorsorgeCent,
        basisKvPvCent,
        sonstigeVorsorgeCent,
        hoechstbetragCent,
        abziehbarSonstigeCent: Math.min(sonstigeVorsorgeCent, Math.max(0, hoechstbetragCent - basisKvPvCent)),
      },
      lohnersatzCent,
      veranlagung,
      ueberPauschbetragCent,
      mobilitaetspraemie: {
        antrag: mobilitaetsantrag,
        maximalCent: maxPraemieCent >= rates.mobilitaetspraemie_min_cent ? maxPraemieCent : 0,
      },
      kap: {
        eintraege: kapBescheinigungen.length + kapOhneAbzug.length,
        ertraegeCent: kapErtraegeCent,
        verlusteCent:
          sumBy(
            kapBescheinigungen,
            ({ payload }) => payload.verlustbescheinigung_aktien_cent + payload.verlustbescheinigung_sonst_cent,
          ) +
          sumBy(kapOhneAbzug, ({ payload }) => (payload.verlust_aktien_cent ?? 0) + (payload.verlust_sonst_cent ?? 0)),
        sparerPauschbetragCent: sparerPbCent,
        steuerabzugCent: sumBy(
          kapBescheinigungen,
          ({ payload }) => payload.kapest_cent + payload.soli_cent + payload.kist_cent,
        ),
        auslSteuerOffenCent,
      },
      so: {
        eintraege: soVerkaeufe.length + soZufluesse.length,
        veraeusserungen: {
          gewinnCent: soGewinnCent,
          freigrenzeCent: rates.freigrenze_23_cent,
          steuerpflichtigCent: so23SteuerpflichtigCent,
        },
        leistungen: {
          einkuenfteCent: soEinkuenfteCent,
          freigrenzeCent: rates.freigrenze_22_nr3_cent,
          steuerpflichtigCent: so22SteuerpflichtigCent,
        },
      },
    },
    hinweise,
    fehler,
  };
}

export type EstEingaben = ReturnType<typeof berechne<Profile>>["eingaben"];
