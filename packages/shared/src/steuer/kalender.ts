import { addDays, differenceInCalendarWeeks, eachDayOfInterval, formatISO, getISODay, parseISO } from "date-fns";
import type { Ausnahme, GespeicherteAusnahme, GespeicherteRegel } from "../contracts/kalender";

export type Tagesart = Ausnahme["art"] | "feiertag" | "frei";

export type KalenderTag = {
  datum: string;
  art: Tagesart;
  staette_id?: string;
  regel_id?: string;
  ausnahme_id?: string;
};

export type KalenderEingaben = {
  staetten: readonly { id: string; von?: string; bis?: string }[];
  regeln: readonly GespeicherteRegel[];
  ausnahmen: readonly GespeicherteAusnahme[];
  feiertage: ReadonlySet<string>;
};

export type Fahrtzeitraum = { von: string; bis: string; tage: number };
export type KalenderSumme = { fahrten: Record<string, Fahrtzeitraum>; homeofficeTage: number };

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
  return eachDayOfInterval({ start, end: addDays(parseISO(`${jahr + 1}-01-01`), -1) }).map((date) =>
    tag(formatISO(date, { representation: "date" }), date, eingaben),
  );
}

export function kalenderSumme(tage: readonly KalenderTag[]): KalenderSumme {
  const fahrten = new Map<string, Fahrtzeitraum>();
  let homeofficeTage = 0;
  for (const { datum, art, staette_id } of tage) {
    if (art === "homeoffice") homeofficeTage += 1;
    if (art !== "fahrt" || !staette_id) continue;
    const bisher = fahrten.get(staette_id);
    fahrten.set(
      staette_id,
      bisher ? { ...bisher, bis: datum, tage: bisher.tage + 1 } : { von: datum, bis: datum, tage: 1 },
    );
  }
  // WHY: Stätte IDs like "constructor" must not resolve to inherited Object properties.
  return {
    fahrten: Object.assign(Object.create(null) as Record<string, Fahrtzeitraum>, Object.fromEntries(fahrten)),
    homeofficeTage,
  };
}
