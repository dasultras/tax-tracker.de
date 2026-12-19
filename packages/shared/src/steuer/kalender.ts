import { addDays, differenceInCalendarWeeks, eachDayOfInterval, formatISO, getISODay, parseISO } from "date-fns";
import type { Ausnahme, GespeicherteAusnahme, GespeicherteRegel } from "../contracts/kalender";

export type Tagesart = Ausnahme["art"] | "feiertag" | "frei";

export type KalenderTag = {
  datum: string;
  art: Tagesart;
  staette_id?: string;
  wohnort_id?: string;
  regel_id?: string;
  ausnahme_id?: string;
};

export type KalenderEingaben = {
  staetten: readonly { id: string; von?: string; bis?: string }[];
  wohnorte?: readonly Wohnort[];
  regeln: readonly GespeicherteRegel[];
  ausnahmen: readonly GespeicherteAusnahme[];
  feiertage: ReadonlySet<string>;
};

export type Fahrtzeitraum = { von: string; bis: string; tage: number };
export type FahrtStrecke = Fahrtzeitraum & { staette_id: string; wohnort_id?: string };
export type KalenderSumme = {
  strecken: FahrtStrecke[];
  fahrten: Record<string, Fahrtzeitraum>;
  homeofficeTage: number;
};

type Wohnort = { id: string; bis?: string };
type Wohnzeitraum = { id?: string; von?: string; bis?: string };

export function wohnortZeitraeume(adressen: readonly Wohnort[] = []): Wohnzeitraum[] {
  const periods: Wohnzeitraum[] = [];
  let von: string | undefined;
  for (const { id, bis } of adressen.toSorted((a, b) => (a.bis ?? "").localeCompare(b.bis ?? ""))) {
    if (!bis) continue;
    periods.push({ id, von, bis });
    von = formatISO(addDays(parseISO(bis), 1), { representation: "date" });
  }
  periods.push({ von });
  return periods;
}

export function wohnortAm(datum: string, adressen: readonly Wohnort[] = []) {
  let active: Wohnort | undefined;
  for (const row of adressen) {
    if (row.bis && row.bis >= datum && (!active?.bis || row.bis < active.bis)) active = row;
  }
  return active?.id;
}

export function pendlerStreckenImJahr(
  jahr: number,
  staetten: KalenderEingaben["staetten"],
  adressen?: readonly Wohnort[],
) {
  const routes: Omit<FahrtStrecke, "tage">[] = [];
  for (const home of wohnortZeitraeume(adressen)) {
    for (const workplace of staetten) {
      const von = [`${jahr}-01-01`, home.von ?? "", workplace.von ?? ""].toSorted()[2]!;
      const bis = [`${jahr}-12-31`, home.bis, workplace.bis].toSorted()[0]!;
      if (von <= bis) routes.push({ staette_id: workplace.id, wohnort_id: home.id, von, bis });
    }
  }
  return routes.toSorted(
    (a, b) => a.von.localeCompare(b.von) || a.bis.localeCompare(b.bis) || a.staette_id.localeCompare(b.staette_id),
  );
}

export function findFahrtStrecke(kalender: KalenderSumme, staetteId: string, wohnortId?: string) {
  return kalender.strecken.find((s) => s.staette_id === staetteId && s.wohnort_id === wohnortId);
}

const within = (datum: string, ab?: string, bis?: string) => (!ab || ab <= datum) && (!bis || datum <= bis);

function regelTrifft(regel: GespeicherteRegel, datum: string, date: Date) {
  return (
    within(datum, regel.ab, regel.bis) &&
    regel.wochentage.includes(getISODay(date)) &&
    differenceInCalendarWeeks(date, parseISO(regel.ab), { weekStartsOn: 1 }) % regel.alle_n_wochen === 0
  );
}

function tag(datum: string, date: Date, eingaben: KalenderEingaben): KalenderTag {
  const beschaeftigt = (staetteId: string | undefined) =>
    eingaben.staetten.some(({ id, von, bis }) => id === staetteId && within(datum, von, bis));
  const ausnahme = eingaben.ausnahmen.findLast(
    ({ art, staette_id, ab, bis }) => within(datum, ab, bis) && (art !== "fahrt" || beschaeftigt(staette_id)),
  );
  if (ausnahme) return { datum, art: ausnahme.art, staette_id: ausnahme.staette_id, ausnahme_id: ausnahme.id };
  if (eingaben.feiertage.has(datum)) return { datum, art: "feiertag" };
  const aktiv = eingaben.regeln.filter((regel) => regelTrifft(regel, datum, date));
  const fahrt = aktiv.find(({ art, staette_id }) => art === "fahrt" && beschaeftigt(staette_id));
  if (fahrt) return { datum, art: "fahrt", staette_id: fahrt.staette_id, regel_id: fahrt.id };
  const homeoffice = aktiv.find(({ art }) => art === "homeoffice");
  if (homeoffice) return { datum, art: "homeoffice", regel_id: homeoffice.id };
  return { datum, art: "frei" };
}

export function kalenderTage(jahr: number, eingaben: KalenderEingaben): KalenderTag[] {
  const start = parseISO(`${jahr}-01-01`);
  return eachDayOfInterval({ start, end: addDays(parseISO(`${jahr + 1}-01-01`), -1) }).map((date) => {
    const day = tag(formatISO(date, { representation: "date" }), date, eingaben);
    if (day.art === "fahrt") {
      const id = wohnortAm(day.datum, eingaben.wohnorte);
      if (id) day.wohnort_id = id;
    }
    return day;
  });
}

export function kalenderSumme(tage: readonly KalenderTag[]): KalenderSumme {
  const fahrten = new Map<string, Fahrtzeitraum>();
  const strecken: FahrtStrecke[] = [];
  let homeofficeTage = 0;
  for (const { datum, art, staette_id, wohnort_id } of tage) {
    if (art === "homeoffice") homeofficeTage += 1;
    if (art !== "fahrt" || !staette_id) continue;
    const route = strecken.find((s) => s.staette_id === staette_id && s.wohnort_id === wohnort_id);
    if (route) {
      route.bis = datum;
      route.tage++;
    } else strecken.push({ staette_id, wohnort_id, von: datum, bis: datum, tage: 1 });
    const bisher = fahrten.get(staette_id);
    fahrten.set(
      staette_id,
      bisher ? { ...bisher, bis: datum, tage: bisher.tage + 1 } : { von: datum, bis: datum, tage: 1 },
    );
  }
  // WHY: Stätte IDs like "constructor" must not resolve to inherited Object properties.
  return {
    strecken,
    fahrten: Object.assign(Object.create(null) as Record<string, Fahrtzeitraum>, Object.fromEntries(fahrten)),
    homeofficeTage,
  };
}
