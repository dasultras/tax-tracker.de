import { createHash } from "node:crypto";
import { addMonths, getDaysInYear, getMonth, getYear, parseISO, startOfMonth } from "date-fns";
import type { Entry } from "../contracts/entry";
import type { Profile } from "../contracts/profile";
import type { YearAngaben } from "../contracts/tax-year";
import { JAHRESWERTE, supportedTaxYearSchema, type Jahreswerte, type SupportedTaxYear } from "./jahreswerte";

export type TaxEntry<K extends Entry["kind"] = Entry["kind"]> = Extract<Entry, { kind: K }> & { id: string };
type Arbeitsmittel = TaxEntry<"n.arbeitsmittel">;
export type TaxRef = { entryIds: string[] } | { profile: string } | { angabe: string };
export type ServerMeldung = { code: string; text: string; ref: TaxRef };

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
): string {
  const content = (rows: readonly TaxEntry[]) =>
    rows
      .map(({ id, kind, titel, datum, payload }) => [id, kind, titel, datum ?? null, payload])
      .toSorted(([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
  return createHash("sha256")
    .update(JSON.stringify(canonical([jahr, profile, angaben, content(entries), content(allArbeitsmittel)])))
    .digest("hex");
}

export function sumBy<T>(rows: readonly T[], value: (row: T) => number): number {
  return rows.reduce((sum, row) => sum + value(row), 0);
}

// WHY: BMF Entfernungspauschale Rz. 14 & 22: tax-free Sammelbeförderung yields no allowance; car km consume the 20 km tier first.
export function commuteAmounts({ tage, km_pkw, km_oepnv }: TaxEntry<"n.wege">["payload"], rates: Jahreswerte) {
  const distanceAmount = (distance: number) =>
    tage *
    (Math.min(distance, 20) * rates.entfernung_bis_20_km_cent +
      Math.max(0, distance - 20) * rates.entfernung_ab_21_km_cent);
  const eligibleKm = km_pkw + km_oepnv;
  const total = distanceAmount(eligibleKm);
  const car = distanceAmount(km_pkw);
  return {
    car,
    other: total - car,
    longCar: Math.max(0, km_pkw - 20) * tage * rates.entfernung_ab_21_km_cent,
    longOther: Math.max(0, eligibleKm - Math.max(20, km_pkw)) * tage * rates.entfernung_ab_21_km_cent,
  };
}

export function tripFare(payload: TaxEntry<"n.reise">["payload"]) {
  if (payload.firmenwagen) return { cent: 0 };
  if ("fahrtkosten_cent" in payload) return { cent: payload.fahrtkosten_cent };
  const rate = payload.fahrzeug === "pkw" ? 30 : 20;
  return { cent: payload.km_gefahren * rate, rate, km: payload.km_gefahren };
}

function afa(jahr: SupportedTaxYear, { datum, payload }: Arbeitsmittel): { cent: number; missingDuration: boolean } {
  const purchase = parseISO(datum);
  const purchaseYear = getYear(purchase);
  const netto = Math.round(payload.betrag_cent / (1 + payload.ust_pct / 100));
  const supportedPurchaseYear = supportedTaxYearSchema.safeParse(purchaseYear);
  const gwg = JAHRESWERTE[supportedPurchaseYear.success ? supportedPurchaseYear.data : jahr].gwg_netto_cent;
  if (payload.ist_computer || netto <= gwg) {
    return { cent: purchaseYear === jahr ? payload.betrag_cent : 0, missingDuration: false };
  }
  if (payload.nutzungsdauer_jahre === undefined) return { cent: 0, missingDuration: purchaseYear <= jahr };
  const totalMonths = payload.nutzungsdauer_jahre * 12;
  const elapsed = (jahr - purchaseYear) * 12 - getMonth(purchase);
  const before = Math.min(totalMonths, Math.max(0, elapsed));
  const after = Math.min(totalMonths, Math.max(0, elapsed + 12));
  return {
    cent:
      Math.round((payload.betrag_cent * after) / totalMonths) -
      Math.round((payload.betrag_cent * before) / totalMonths),
    missingDuration: false,
  };
}

export function berechne<P extends Profile | null>(
  jahr: SupportedTaxYear,
  profile: P,
  year: { angaben: YearAngaben },
  entries: readonly TaxEntry[],
  allArbeitsmittel: readonly Arbeitsmittel[],
) {
  const rates = JAHRESWERTE[jahr];
  const sorted = entries.toSorted((a, b) => (a.datum ?? "").localeCompare(b.datum ?? "") || a.id.localeCompare(b.id));
  const lstb = sorted.filter((entry) => entry.kind === "lstb");
  const wege = sorted.filter((entry) => entry.kind === "n.wege");
  const homeoffice = sorted.filter((entry) => entry.kind === "n.homeoffice");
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
    .map((entry) => ({ ...entry, cent: Math.max(0, entry.payload.betrag_cent - (entry.payload.zuschuss_cent ?? 0)) }));
  const sonstige = sorted
    .filter((entry) => entry.kind === "n.sonstige")
    .map((entry) => ({ ...entry, cent: entry.payload.betrag_cent }));
  const reisen = sorted
    .filter((entry) => entry.kind === "n.reise")
    .map((entry) => ({ ...entry, fare: tripFare(entry.payload) }));
  const verpflegung = sorted.filter((entry) => entry.kind === "n.verpflegung");
  const hoOhne = homeoffice.filter(({ payload }) => jahr >= 2023 && payload.kein_anderer_arbeitsplatz);
  const hoRegulaer = homeoffice.filter((entry) => !hoOhne.includes(entry));
  const hoTage = sumBy(homeoffice, ({ payload }) => payload.tage);
  const kalenderTage = getDaysInYear(new Date(jahr, 0, 1));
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

  const religionChanges = (profile?.religion ?? []).toSorted((a, b) => a.ab.localeCompare(b.ab));
  const effectiveReligion = religionChanges.map(({ ab, code }, index) => {
    const date = parseISO(ab);
    const nrwExit =
      profile?.bufa.startsWith("5") && code === "11" && religionChanges[index - 1]?.code !== "11" && index > 0;
    return { date: nrwExit ? addMonths(startOfMonth(date), 1) : startOfMonth(date), code };
  });
  const religion = Array.from(
    { length: 12 },
    (_, month) => effectiveReligion.findLast(({ date }) => date <= new Date(jahr, month, 1))?.code ?? "11",
  );

  const fehler: ServerMeldung[] = [];
  const hinweise: ServerMeldung[] = [];
  const invalidClasses = lstb.filter(({ payload }) => payload.steuerklasse === 3 || payload.steuerklasse === 4);
  const badDistance = wege.filter(
    ({ payload: { km, km_pkw, km_sammel, km_oepnv } }) => km !== km_pkw + km_sammel + km_oepnv,
  );
  const badPeriod = wege.filter(
    ({ payload: { von, bis } }) => von > bis || getYear(parseISO(von)) !== jahr || getYear(parseISO(bis)) !== jahr,
  );
  const missingStaetten = profile
    ? wege.filter(({ payload }) => !profile.staetten.some(({ id }) => id === payload.staette_id))
    : [];
  const missingStaettenIds = new Set(missingStaetten.map(({ id }) => id));
  if (sumBy(wege, ({ payload }) => payload.tage) + sumBy(hoRegulaer, ({ payload }) => payload.tage) > kalenderTage) {
    fehler.push({
      code: "kalendertage",
      text: `Fahrtage und reguläre Homeoffice-Tage überschreiten die ${kalenderTage} Kalendertage.`,
      ref: { entryIds: [...wege, ...hoRegulaer].map(({ id }) => id) },
    });
  }
  if (badDistance.length)
    fehler.push({
      code: "wege-km",
      text: "Die Teilstrecken ergeben zusammen nicht die gesamte Entfernung.",
      ref: { entryIds: badDistance.map(({ id }) => id) },
    });
  if (badPeriod.length)
    fehler.push({
      code: "wege-zeitraum",
      text: "Der Zeitraum der Arbeitswege muss vollständig im gewählten Steuerjahr liegen.",
      ref: { entryIds: badPeriod.map(({ id }) => id) },
    });
  if (missingDuration.length)
    fehler.push({
      code: "arbeitsmittel-nutzungsdauer",
      text: "Für Arbeitsmittel über 800 € netto fehlt die Nutzungsdauer in Jahren.",
      ref: { entryIds: missingDuration.map(({ id }) => id) },
    });
  if (jahr === 2022 && hoTage > rates.homeoffice_max_tage)
    fehler.push({
      code: "homeoffice-2022",
      text: "Für 2022 sind höchstens 120 Homeoffice-Tage möglich.",
      ref: { entryIds: homeoffice.map(({ id }) => id) },
    });
  if (invalidClasses.length)
    hinweise.push({
      code: "steuerklasse",
      text: "Die Steuerklasse 3 oder 4 passt üblicherweise nicht zur Einzelveranlagung einer ledigen Person.",
      ref: { entryIds: invalidClasses.map(({ id }) => id) },
    });
  if (profile && religion.every((code) => code === "11") && lohn.kistCent > 0)
    hinweise.push({
      code: "religion-kist",
      text: "Die Lohnsteuerbescheinigung enthält Kirchensteuer. Prüfe die Religionsangaben für dieses Jahr.",
      ref: { profile: "religion" },
    });
  if (missingStaetten.length)
    fehler.push({
      code: "taetigkeitsstaette",
      text: "Mindestens eine Fahrt verweist auf eine fehlende Tätigkeitsstätte.",
      ref: { entryIds: missingStaetten.map(({ id }) => id) },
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
    homeofficeCent: Math.min(hoTage, rates.homeoffice_max_tage) * rates.homeoffice_tag_cent,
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
  const ueberPauschbetragCent = Math.max(0, werbungskostenCent - pauschbetragCent);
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
  const maxPraemieCent = Math.round(
    (Math.min(ueberPauschbetragCent, abKm21Cent, rates.grundfreibetrag_cent) * rates.mobilitaetspraemie_pct) / 100,
  );

  return {
    eingaben: {
      profile,
      angaben: year.angaben,
      lstb,
      religion,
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
    },
    vorschau: {
      lohn,
      werbungskosten,
      werbungskostenCent,
      pauschbetragCent,
      ueberPauschbetragCent,
      mobilitaetspraemie: {
        antrag: mobilitaetsantrag,
        maximalCent: maxPraemieCent >= rates.mobilitaetspraemie_min_cent ? maxPraemieCent : 0,
      },
    },
    hinweise,
    fehler,
  };
}

export type EstEingaben = ReturnType<typeof berechne<Profile>>["eingaben"];
