import { format, parseISO } from "date-fns";
import {
  type berechne,
  distributeRoundedEuros,
  krankengeldCent,
  roundEuro,
  sumBy,
  verdichten,
  type EstEingaben,
  type TaxRef,
} from "./berechne";
import { aktuelleAdresse } from "./kalender";
import { FELDER } from "./felder";
import type { SupportedTaxYear } from "./jahreswerte";

export type EstMode = "validiere" | "sende" | "sende_test";
export type TraceTarget = { klasse: "B" | "C"; ref: TaxRef | null; label?: string };
export type EstTrace = Record<string, TraceTarget>;
type FieldKey = keyof typeof FELDER;

const APP_NAME = "Tax Tracker";
// WHY: ELSTER accepts 99999 only locally and has blocked the sample ID 74931.
const TEST_HERSTELLER_ID = "99999";
export const BLOCKED_HERSTELLER_IDS = new Set([TEST_HERSTELLER_ID, "74931"]);
const CLIENT_VERSION = "1.0";
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

export function escapeXml(text: string | number): string {
  return String(text).replace(/[&<>"']/g, (character) => ESCAPES[character]!);
}

type XmlChildren = Map<string, string | XmlChildren>;

function render(nodes: XmlChildren): string {
  return [...nodes]
    .map(([segment, value]) => {
      const tag = segment.replace(/\[\d+\]$/, "");
      return `<${tag}>${typeof value === "string" ? escapeXml(value) : render(value)}</${tag}>`;
    })
    .join("");
}

const refs = (rows: readonly { id: string }[]) => ({ entryIds: rows.map(({ id }) => id) });

const VERAEUSSERUNG = {
  2022: {
    person: "soWgPerson",
    text: "soWgText",
    angeschafft: "soWgAngeschafft",
    veraeussert: "soWgVeraeussert",
    erloes: "soWgErloes",
    kosten: "soWgKosten",
    wk: "soWgWk",
  },
  krypto: {
    person: "soKryptoPerson",
    text: "soKryptoText",
    angeschafft: "soKryptoAngeschafft",
    veraeussert: "soKryptoVeraeussert",
    erloes: "soKryptoErloes",
    kosten: "soKryptoKosten",
    wk: "soKryptoWk",
  },
  2026: {
    person: "soKryptoPerson",
    text: "soVerkaufText",
    angeschafft: "soVerkaufAngeschafft",
    veraeussert: "soVerkaufVeraeussert",
    erloes: "soVerkaufErloes",
    kosten: "soVerkaufKosten",
    wk: "soVerkaufWk",
  },
} as const satisfies Record<string, Record<string, FieldKey>>;

type FieldSource = { anlage: string; feldkennung: string; label: string; entryIds: string[] };

export function mapEstFields(jahr: SupportedTaxYear, input: ReturnType<typeof berechne>["eingaben"]) {
  const {
    profile,
    angaben,
    lstb,
    religion,
    kistPaidRows,
    kistRefunds,
    spenden,
    kvMeldungen,
    versicherungen,
    lohnersatz,
    wege,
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
  } = input;
  const xmlFields: XmlChildren = new Map();
  const trace: EstTrace = Object.create(null);
  const amounts = new Map<string, FieldSource & { betragCent: number }>();
  const quantities: (FieldSource & { wert: number; einheit: "tage" | "km" })[] = [];

  function write(
    key: FieldKey,
    value: string | number | boolean | undefined,
    ref: TaxRef | null = null,
    index = 1,
    allowZero = false,
  ) {
    const { anlage, xmlPfad, kennung, label, format: fieldFormat, klasse, jahre, round } = FELDER[key];
    if ((jahre?.ab && jahr < jahre.ab) || (jahre?.bis && jahr > jahre.bis)) return;
    const segments = xmlPfad
      .split("/")
      .map((segment) => (segment.endsWith("[]") ? `${segment.slice(0, -2)}[${index}]` : `${segment}[1]`));
    trace[`/${segments.join("/")}`] = { klasse, ref, label };
    const previous = trace[kennung];
    let fallbackRef = ref;
    if (previous?.ref && ref && "entryIds" in previous.ref && "entryIds" in ref) {
      fallbackRef = { entryIds: [...new Set([...previous.ref.entryIds, ...ref.entryIds])] };
    }
    trace[kennung] = { klasse, ref: fallbackRef, label };

    if (value === undefined || value === false || value === "" || (value === 0 && !allowZero)) return;
    if (fieldFormat === "int") {
      value = roundEuro(Number(value), round);
      if (value === 0 && !allowZero) return;
    }
    if (klasse === "C" && ref && "entryIds" in ref && ref.entryIds.length && typeof value === "number") {
      const field = { anlage, feldkennung: kennung, label, entryIds: ref.entryIds };
      if (fieldFormat === "int" || fieldFormat === "cent") {
        const previousAmount = amounts.get(kennung);
        const betragCent = (fieldFormat === "int" ? value * 100 : value) + (previousAmount?.betragCent ?? 0);
        const entryIds = previousAmount ? [...new Set([...previousAmount.entryIds, ...ref.entryIds])] : ref.entryIds;
        amounts.set(kennung, { ...field, betragCent, entryIds });
      } else if (fieldFormat === "tage" || fieldFormat === "km") {
        quantities.push({ ...field, wert: value, einheit: fieldFormat });
      }
    }
    if (fieldFormat === "cent") value = (Number(value) / 100).toFixed(2).replace(".", ",");
    if (fieldFormat === "datum") value = format(parseISO(String(value)), "dd.MM.yyyy");
    if (fieldFormat === "flagX") value = "X";
    if (fieldFormat === "flag1") value = "1";

    let branch = xmlFields;
    for (const segment of segments.slice(0, -1)) {
      const child = branch.get(segment);
      if (child instanceof Map) {
        branch = child;
      } else {
        const nodes: XmlChildren = new Map();
        branch.set(segment, nodes);
        branch = nodes;
      }
    }
    branch.set(segments.at(-1)!, String(value));
  }

  function costs(
    rows: readonly { id: string; titel: string; cent: number }[],
    text: FieldKey,
    amount: FieldKey,
    total?: FieldKey,
  ): number {
    const round = FELDER[amount].round;
    const written = rows.map((row) => ({ ...row, euro: roundEuro(row.cent, round) })).filter(({ euro }) => euro !== 0);
    verdichten(written, 99, [(row) => row.titel]).forEach((group, index) => {
      const ref = refs(group);
      const titel = group[0]!.titel;
      write(text, group.every((row) => row.titel === titel) ? titel : FELDER[text].label, ref, index + 1);
      write(amount, sumBy(group, ({ euro }) => euro) * 100, ref, index + 1);
    });
    const sumEuro = sumBy(written, ({ euro }) => euro);
    if (total && sumEuro !== 0) write(total, sumEuro * 100, refs(written));
    return sumEuro;
  }

  write("einkommensteuer", true);
  write("sparZulage", angaben.antraege.spar_zulage, { angabe: "antraege.spar_zulage" });
  write("kistKap", angaben.antraege.kist_kap, { angabe: "antraege.kist_kap" });
  write("verlustfeststellung", angaben.antraege.verlustfeststellung, { angabe: "antraege.verlustfeststellung" });
  write(
    "mobilitaetsantrag",
    mobilitaetsantrag,
    refs(wege.filter(({ payload }) => payload.km_pkw + payload.km_oepnv >= 21)),
  );
  const { person, bank } = profile ?? {};
  const adresse = profile ? aktuelleAdresse(profile.adressen) : undefined;
  const prefix = adresse && profile ? `adressen.${profile.adressen.indexOf(adresse)}` : "adressen";
  const ort = adresse?.ort.slice(0, jahr <= 2023 ? 20 : 25);
  const wechsel = new Set(religion).size > 1;
  write("belege", angaben.belege_nachgereicht, { angabe: "belege_nachgereicht" });
  write("altesFinanzamt", profile?.fa_bisher_by_year?.[jahr], { profile: "fa_bisher_by_year" });
  write("telefon", profile?.telefon, { profile: "telefon" });
  write("geburtsdatum", person?.geburtsdatum, { profile: "person.geburtsdatum" });
  write("name", person?.name, { profile: "person.name" });
  write("vorname", person?.vorname, { profile: "person.vorname" });
  write("titel", person?.titel, { profile: "person.titel" });
  write("religion", wechsel ? undefined : religion[0], { profile: "religion" });
  if (wechsel) {
    const first = religion[0];
    const last = religion.at(-1);
    write("religionsWechsel", first === "11" && last !== "11" ? 3 : first !== "11" && last === "11" ? 1 : 2, {
      profile: "religion",
    });
  }
  if (jahr >= 2023) write("beruf", angaben.beruf, { angabe: "beruf" });
  write("strasse", adresse?.strasse, { profile: `${prefix}.strasse` });
  write("hausnr", adresse?.hausnr, { profile: `${prefix}.hausnr` });
  write("hausnrZusatz", adresse?.hausnr_zusatz, { profile: `${prefix}.hausnr_zusatz` });
  write("ergaenzung", adresse?.ergaenzung, { profile: `${prefix}.ergaenzung` });
  write("plz", adresse?.plz, { profile: `${prefix}.plz` });
  write("plzAusland", adresse?.plz_ausland, { profile: `${prefix}.plz_ausland` });
  write("ort", ort, { profile: `${prefix}.ort` });
  write("staat", adresse?.staat, { profile: `${prefix}.staat` });
  if (jahr === 2022) write("beruf", angaben.beruf, { angabe: "beruf" });
  if (bank?.keine) {
    write("keinKonto", true, { profile: "bank.keine" });
  } else if (bank) {
    const foreign = bank.iban && !bank.iban.startsWith("DE");
    write(foreign ? "ibanAusland" : "iban", bank.iban, { profile: "bank.iban" });
    if (foreign) write("bic", bank.bic, { profile: "bank.bic" });
    write("eigenesKonto", !bank.inhaber, { profile: "bank.inhaber" });
    write("inhaber", bank.inhaber, { profile: "bank.inhaber" });
  }
  if (angaben.antraege.spar_zulage) {
    write("sparPerson", "PersonA");
    write("sparAntrag", true, { angabe: "antraege.spar_zulage" });
  }
  function positiveAmounts(
    rows: readonly { id: string; titel: string; payload: { betrag_cent: number } }[],
    limit: number,
    label: string,
    text: FieldKey,
    amount: FieldKey,
    total: FieldKey | readonly FieldKey[],
  ) {
    const groups = verdichten(
      rows.filter(({ payload }) => payload.betrag_cent > 0),
      limit,
      [],
    );
    const cents = groups.map((group) => sumBy(group, ({ payload }) => payload.betrag_cent));
    const sumEuro = roundEuro(
      sumBy(cents, (cent) => cent),
      FELDER[amount].round,
    );
    const euros = distributeRoundedEuros(cents, sumEuro);
    let index = 0;
    groups.forEach((group, position) => {
      const euro = euros[position]!;
      if (euro === 0) return;
      index++;
      write(text, group.length === 1 ? group[0]!.titel : label, refs(group), index);
      write(amount, euro * 100, refs(group), index);
    });
    for (const key of Array.isArray(total) ? total : [total]) {
      write(key, sumEuro * 100, refs(rows));
    }
  }

  const domesticBenefits = lohnersatz.filter(({ payload }) => !payload.ausland);
  const foreignBenefits = lohnersatz.filter(({ payload }) => payload.ausland);
  if ([domesticBenefits, foreignBenefits].some((rows) => sumBy(rows, ({ payload }) => payload.betrag_cent) >= 100)) {
    write("lohnersatzPerson", "PersonA", refs(lohnersatz));
    positiveAmounts(
      domesticBenefits,
      20,
      "Inländische Einkommensersatzleistungen",
      "lohnersatzInlText",
      "lohnersatzInlBetrag",
      "lohnersatzInlSum",
    );
    positiveAmounts(
      foreignBenefits,
      20,
      "Ausländische Einkommensersatzleistungen",
      "lohnersatzAuslText",
      "lohnersatzAuslBetrag",
      "lohnersatzAuslSum",
    );
  }

  if (angaben.ergaenzend !== "keine") {
    const reason = { nicht_erklaerbar: 1, abweichend: 2, vertieft: 3, mehrere: 4 }[angaben.ergaenzend];
    write("ergaenzend", jahr >= 2025 ? reason : 1, { angabe: "ergaenzend" });
    write("ergaenzendText", angaben.ergaenzend_text, { angabe: "ergaenzend_text" });
  }

  if (wechsel) {
    write("religionsPerson", "PersonA", { profile: "religion" });
    const months = [
      "religion0",
      "religion1",
      "religion2",
      "religion3",
      "religion4",
      "religion5",
      "religion6",
      "religion7",
      "religion8",
      "religion9",
      "religion10",
      "religion11",
    ] as const;
    months.forEach((key, month) => write(key, religion[month], { profile: "religion" }));
  }

  verdichten(kistPaidRows, 99, []).forEach((rows, index) => {
    const ref = refs(rows);
    write("kistText", rows.length === 1 ? rows[0]!.titel : "Gezahlte Kirchensteuer", ref, index + 1);
    write(
      "kistBetrag",
      sumBy(rows, ({ cent }) => cent),
      ref,
      index + 1,
    );
  });
  write(
    "kistSumme",
    sumBy(kistPaidRows, ({ cent }) => cent),
    refs(kistPaidRows),
  );
  write(
    "kistErstattet",
    sumBy(kistRefunds, ({ payload }) => payload.betrag_cent),
    refs(kistRefunds),
  );
  positiveAmounts(
    spenden.filter(({ payload }) => payload.empfaenger_art === "gemeinnuetzig"),
    99,
    "Gemeinnützige Spenden",
    "spendeText",
    "spendeBetrag",
    ["spendeSum2022", "spendeSum"],
  );
  positiveAmounts(
    spenden.filter(({ payload }) => payload.empfaenger_art === "partei"),
    99,
    "Parteispenden",
    "parteiText",
    "parteiBetrag",
    ["parteiSum2022", "parteiSum"],
  );

  const { verlust } = angaben;
  if (verlust.vortrag_festgestellt) {
    write("verlustVortragPerson", "PersonA", { angabe: "verlust.vortrag_festgestellt" });
    write("verlustVortrag", true, { angabe: "verlust.vortrag_festgestellt" });
  }
  write("verlustRuecktrag", verlust.verzicht_ruecktrag_gesamt, { angabe: "verlust.verzicht_ruecktrag_gesamt" });

  if (
    lstb.length ||
    wege.length ||
    hoRegulaer.length ||
    hoOhne.length ||
    arbeitsmittel.length ||
    berufsverband.length ||
    fortbildung.length ||
    reisen.length ||
    verpflegung.length ||
    sonstige.length
  )
    write("nPerson", "PersonA");

  for (const klasse6 of [false, true]) {
    const rows = lstb.filter(({ payload }) => (payload.steuerklasse === 6) === klasse6);
    rows.forEach((row, index) => {
      const { payload } = row;
      const ref = refs([row]);
      write(klasse6 ? "brutto6" : "brutto", payload.brutto_cent, ref, index + 1);
      write(klasse6 ? "lohnsteuer6" : "lohnsteuer", payload.lohnsteuer_cent, ref, index + 1);
      write(klasse6 ? "soli6" : "soli", payload.soli_cent, ref, index + 1);
      write(klasse6 ? "kist6" : "kist", payload.kist_cent, ref, index + 1);
    });
    const main = rows.reduce<(typeof rows)[number] | undefined>(
      (current, row) => (!current || row.payload.brutto_cent > current.payload.brutto_cent ? row : current),
      undefined,
    );
    if (main && !klasse6) write("steuerklasse", main.payload.steuerklasse, refs([main]));
    const ref = refs(rows);
    if (rows.length > 0) {
      write(
        klasse6 ? "bruttoSum6" : "bruttoSum",
        sumBy(rows, ({ payload }) => payload.brutto_cent),
        ref,
        1,
        true,
      );
    }
    write(
      klasse6 ? "lohnsteuerSum6" : "lohnsteuerSum",
      sumBy(rows, ({ payload }) => payload.lohnsteuer_cent),
      ref,
    );
    write(
      klasse6 ? "soliSum6" : "soliSum",
      sumBy(rows, ({ payload }) => payload.soli_cent),
      ref,
    );
    write(
      klasse6 ? "kistSum6" : "kistSum",
      sumBy(rows, ({ payload }) => payload.kist_cent),
      ref,
    );
  }

  const stations = new Map(profile?.staetten.map((staette) => [staette.id, staette]));
  const sammelpunkt = ({ payload }: (typeof wege)[number]) => jahr === 2022 && payload.ziel === 2;
  for (const sammel of [false, true]) {
    const rows = wege.filter((row) => sammelpunkt(row) === sammel);
    rows.forEach((row, index) => {
      const { payload } = row;
      const staette = stations.get(payload.staette_id);
      if (!staette) return;
      const ref = refs([row]);
      const n = index + 1;
      if (!sammel) write("ziel", payload.ziel ?? 1, ref, n);
      write(
        sammel ? "sammelStaette" : "staette",
        `${staette.strasse}, ${staette.plz} ${staette.ort}`,
        { profile: "staetten" },
        n,
      );
      write(
        sammel ? "sammelZeitraum" : "zeitraum",
        `${format(parseISO(payload.von), "dd.MM")}-${format(parseISO(payload.bis), "dd.MM")}`,
        ref,
        n,
      );
      write(sammel ? "sammelTage" : "tage", payload.tage, ref, n);
      write(sammel ? "sammelKm" : "km", payload.km, ref, n);
      write(sammel ? "sammelPkw" : "kmPkw", payload.km_pkw, ref, n);
      write(sammel ? "sammelBef" : "kmSammel", payload.km_sammel, ref, n);
      write(sammel ? "sammelOepnv" : "kmOepnv", payload.km_oepnv, ref, n);
      write(sammel ? "sammelOepnvKosten" : "oepnv", payload.oepnv_kosten_cent, ref, n);
    });
  }
  const commute = lstb.filter(({ payload }) => payload.ag_fahrt_stfrei_cent || payload.ag_fahrt_pausch_cent);
  write(
    "fahrtStfrei",
    sumBy(commute, ({ payload }) => payload.ag_fahrt_stfrei_cent ?? 0),
    refs(commute),
  );
  write(
    "fahrtPausch",
    sumBy(commute, ({ payload }) => payload.ag_fahrt_pausch_cent ?? 0),
    refs(commute),
  );
  const verbandsbeitraege = berufsverband.filter(({ payload }) => jahr < 2026 || !payload.gewerkschaft);
  costs(verbandsbeitraege, "berufsverbandText", "berufsverbandBetrag", "berufsverbandSum");
  if (jahr >= 2026)
    costs(
      berufsverband.filter(({ payload }) => payload.gewerkschaft),
      "gewerkschaftText",
      "gewerkschaftBetrag",
      "gewerkschaftSum",
    );
  costs(arbeitsmittel, "arbeitsmittelText", "arbeitsmittelBetrag", "arbeitsmittelSum");
  write(
    "homeoffice",
    sumBy(hoRegulaer, ({ payload }) => payload.tage),
    refs(hoRegulaer),
  );
  write(
    "homeofficeOhne",
    sumBy(hoOhne, ({ payload }) => payload.tage),
    refs(hoOhne),
  );
  if (jahr >= 2026 && fortbildung.length) {
    const gross = costs(
      fortbildung.map((row) => ({ ...row, cent: row.payload.betrag_cent })),
      "fortbildungText",
      "fortbildungBetrag",
    );
    const refunds = fortbildung.filter(({ payload }) => payload.zuschuss_cent);
    const refund = roundEuro(
      sumBy(refunds, ({ payload }) => payload.zuschuss_cent ?? 0),
      "down",
    );
    write("fortbildungErstattung", refund * 100, refs(refunds.length ? refunds : fortbildung), 1, true);
    write("fortbildungSum", (gross - refund) * 100, refs(fortbildung), 1, true);
  } else costs(fortbildung, "fortbildungText", "fortbildungBetrag", "fortbildungSum");

  costs(sonstige, "sonstigeText", "sonstigeBetrag", "sonstigeSum");
  if (reisen.length) {
    const fares = reisen.map(({ id, titel, fare }) => {
      const formula =
        fare.rate === undefined ? "" : ` (${fare.km} km × ${(fare.rate / 100).toFixed(2).replace(".", ",")} €)`;
      return { id, titel: titel.slice(0, 999 - formula.length) + formula, cent: fare.cent };
    });
    const hotels = reisen.map(({ id, titel, payload }) => ({ id, titel, cent: payload.uebernachtung_cent ?? 0 }));
    const extras = reisen.map(({ id, titel, payload }) => ({ id, titel, cent: payload.reisenebenkosten_cent ?? 0 }));
    write("firmenwagen", reisen.every(({ payload }) => payload.firmenwagen) ? 1 : 2, refs(reisen));
    const fareSum = costs(fares, "reiseText", "reiseBetrag");
    const hotelSum = costs(hotels, "nachtText", "nachtBetrag");
    const extraSum = costs(extras, "nebenText", "nebenBetrag");
    const totalTravelEuro = fareSum + hotelSum + extraSum;
    if (totalTravelEuro !== 0) write("reiseSum", totalTravelEuro * 100, refs(reisen));
    write(
      "reiseErsatz",
      sumBy(reisen, ({ payload }) => payload.erstattung_cent ?? 0),
      refs(reisen),
    );
  }

  const mealRefs = refs(verpflegung);
  write(
    "tage8h",
    sumBy(verpflegung, ({ payload }) => payload.tage_8h),
    mealRefs,
  );
  write(
    "tageAnAb",
    sumBy(verpflegung, ({ payload }) => payload.tage_anab),
    mealRefs,
  );
  write(
    "tage24h",
    sumBy(verpflegung, ({ payload }) => payload.tage_24h),
    mealRefs,
  );
  write(
    "mahlzeiten",
    sumBy(verpflegung, ({ payload }) => payload.kuerzung_cent ?? 0),
    mealRefs,
  );
  const mealRefund = sumBy(verpflegung, ({ payload }) => payload.erstattung_cent ?? 0);
  write("verpflegungErsatz", mealRefund, mealRefs);

  if (kapBescheinigungen.length || kapOhneAbzug.length) {
    type Bescheinigung = (typeof kapBescheinigungen)[number]["payload"];
    type OhneAbzug = (typeof kapOhneAbzug)[number]["payload"];
    const certRefs = refs(kapBescheinigungen);
    const bescheinigt = (field: Exclude<keyof Bescheinigung, "institut_label">) =>
      sumBy(kapBescheinigungen, ({ payload }) => payload[field] ?? 0);
    write("kapPerson", "PersonA");
    write("kapGuenstiger", angaben.kap.guenstiger, { angabe: "kap.guenstiger" });
    write("kapUeberpruefung", angaben.kap.ueberpruefung, { angabe: "kap.ueberpruefung" });
    write("kapErtraege", bescheinigt("ertraege_cent"), certRefs);
    write("kapAktien", bescheinigt("aktien_gewinn_cent"), certRefs);
    write("kapVerlustSonst", bescheinigt("verlustbescheinigung_sonst_cent"), certRefs);
    write("kapVerlustAktien", bescheinigt("verlustbescheinigung_aktien_cent"), certRefs);
    // WHY: ERiC requires both Sparer-Pauschbetrag lines (192036, 192051); line 17 carries allowance used on undeclared accounts
    write("kapSparerPb", bescheinigt("sparer_pb_cent"), certRefs, 1, true);
    write(
      "kapSparerPbNicht",
      angaben.kap.sparer_pb_nicht_erklaert_cent ?? 0,
      angaben.kap.sparer_pb_nicht_erklaert_cent ? { angabe: "kap.sparer_pb_nicht_erklaert_cent" } : null,
      1,
      true,
    );
    // WHY: rounding per origin keeps net lines plus contained losses at or above contained share gains (ERiC 101900007)
    const origins = (["kapInland", "kapAusland"] as const).map((key) => {
      const rows = kapOhneAbzug.filter(({ payload }) => payload.inland === (key === "kapInland"));
      const euro = (target: FieldKey, field: Exclude<keyof OhneAbzug, "quelle_label" | "inland">) =>
        roundEuro(
          sumBy(rows, ({ payload }) => payload[field] ?? 0),
          FELDER[target].round,
        );
      const verlustSonst = euro("kapOhneVerlustSonst", "verlust_sonst_cent");
      const verlustAktien = euro("kapOhneVerlustAktien", "verlust_aktien_cent");
      return {
        key,
        rows,
        netto: euro(key, "ertraege_cent") - verlustSonst - verlustAktien,
        aktien: euro("kapOhneAktien", "aktien_gewinn_cent"),
        verlustSonst,
        verlustAktien,
      };
    });
    for (const { key, rows, netto } of origins) {
      if (rows.length) write(key, netto * 100, refs(rows), 1, true);
    }
    const ohneRefs = refs(kapOhneAbzug);
    write("kapOhneAktien", sumBy(origins, ({ aktien }) => aktien) * 100, ohneRefs);
    write("kapOhneVerlustSonst", sumBy(origins, ({ verlustSonst }) => verlustSonst) * 100, ohneRefs);
    write("kapOhneVerlustAktien", sumBy(origins, ({ verlustAktien }) => verlustAktien) * 100, ohneRefs);
    // WHY: ERiC 192031 requires an explicit E1904701=0,00 when Steuereinbehalt review is requested on a certificate with zero tax
    write(
      "kapKapest",
      bescheinigt("kapest_cent"),
      certRefs,
      1,
      angaben.kap.ueberpruefung && kapBescheinigungen.length > 0,
    );
    write("kapSoli", bescheinigt("soli_cent"), certRefs);
    write("kapKist", bescheinigt("kist_cent"), certRefs);
    write("kapAuslAngerechnet", bescheinigt("ausl_st_angerechnet_cent"), certRefs);
    const auslOffen = [...kapBescheinigungen, ...kapOhneAbzug].filter(({ payload }) => payload.ausl_st_offen_cent);
    write(
      "kapAuslOffen",
      sumBy(auslOffen, ({ payload }) => payload.ausl_st_offen_cent ?? 0),
      refs(auslOffen),
    );
  }

  if (soLeistungen.length || soLeistungWk) {
    const ref = refs(soZufluesse);
    const einnahmen = sumBy(soLeistungen, ({ euro }) => euro);
    write("soLeistPerson", "PersonA");
    write("soLeistKrypto", true, ref);
    soLeistungen.forEach(({ rows, text, euro, wk }, index) => {
      write(jahr === 2022 ? "soLeistText2022" : "soLeistText", text, refs(rows), index + 1);
      write(jahr === 2022 ? "soLeistBetrag2022" : "soLeistBetrag", euro * 100, refs(rows), index + 1, true);
      if (wk) write("soLeistKosten", wk * 100, refs(rows), index + 1);
    });
    write(jahr >= 2026 ? "soKryptoEinnahmenSum" : "soLeistSum", einnahmen * 100, ref, 1, true);
    write(
      jahr >= 2026 ? "soKryptoWkSum" : "soLeistWk",
      soLeistungWk * 100,
      refs(soZufluesse.filter(({ payload }) => payload.wk_cent)),
    );
    write("soLeistEinkuenfte", (einnahmen - soLeistungWk) * 100, ref, 1, true);
    if (einnahmen < soLeistungWk)
      write("soLeistRuecktrag", verlust.verzicht_ruecktrag_so22, { angabe: "verlust.verzicht_ruecktrag_so22" });
  }

  if (soVeraeusserungen.length) {
    const fields = VERAEUSSERUNG[jahr === 2022 || jahr === 2026 ? jahr : "krypto"];
    write(fields.person, "PersonA");
    const sales = refs(soVeraeusserungen.flatMap(({ rows }) => rows));
    write("soKrypto", true, sales);
    soVeraeusserungen.forEach(({ rows, text, erloes, kosten, wk, gewinn }, index) => {
      const ref = refs(rows);
      const n = index + 1;
      const single = rows.length === 1 ? rows[0]!.payload : undefined;
      write(fields.text, text, ref, n);
      if (jahr >= 2026) {
        const platforms = new Set(rows.map(({ payload }) => payload.plattform));
        write(
          "soVerkaufPlattform",
          platforms.size === 1 ? rows[0]!.payload.plattform : "Mehrere Handelsplattformen",
          ref,
          n,
        );
      }
      write(fields.angeschafft, single?.angeschafft_am, ref, n);
      write(fields.veraeussert, single?.veraeussert_am, ref, n);
      write(fields.erloes, erloes * 100, ref, n, jahr >= 2026);
      write(fields.kosten, kosten * 100, ref, n, jahr >= 2026);
      write(fields.wk, wk * 100, ref, n);
      write(jahr === 2022 ? "soWgGewinn" : "soKryptoGewinn", gewinn * 100, ref, n, true);
    });
    if (jahr >= 2026) {
      write("soVerkaufErloesSum", sumBy(soVeraeusserungen, ({ erloes }) => erloes) * 100, sales, 1, true);
      write("soVerkaufKostenSum", sumBy(soVeraeusserungen, ({ kosten }) => kosten) * 100, sales, 1, true);
      write("soVerkaufWkSum", sumBy(soVeraeusserungen, ({ wk }) => wk) * 100, sales);
    }
  }

  if (jahr >= 2026 && angaben.krypto_ausserhalb_frist_cent !== undefined) {
    write("soKryptoPerson", "PersonA");
    write(
      "soAusserhalbFrist",
      angaben.krypto_ausserhalb_frist_cent,
      { angabe: "krypto_ausserhalb_frist_cent" },
      1,
      true,
    );
  }

  if (verlust.verzicht_ruecktrag_so23 && sumBy(soVeraeusserungen, ({ gewinn }) => gewinn) < 0) {
    const ref = { angabe: "verlust.verzicht_ruecktrag_so23" };
    write("soVerkaufRuecktragPerson", "PersonA", ref);
    write("soVerkaufRuecktrag", true, ref);
  }

  const contributions = [
    [
      "rvPerson",
      [
        ["rvAn", "rv_an_cent"],
        ["rvAg", "rv_ag_cent"],
      ],
    ],
    [
      "kvPerson",
      [
        ["kvAn", "kv_an_cent"],
        ["pvAn", "pv_an_cent"],
      ],
    ],
    [
      "zuschussPerson",
      [
        ["kvZuschuss", "kv_zuschuss_24a_cent"],
        ["kvPrivZuschuss", "kv_zuschuss_24b_cent"],
        ["pvZuschuss", "kv_zuschuss_24c_cent"],
      ],
    ],
    ["avPerson", [["avAn", "av_an_cent"]]],
  ] as const;
  for (const [personKey, fields] of contributions) {
    for (const [key, value] of fields) {
      const rows = lstb.filter(({ payload }) => payload[value]);
      const cent = sumBy(rows, ({ payload }) => payload[value] ?? 0);
      if (roundEuro(cent, FELDER[key].round) === 0) continue;
      write(personKey, "PersonA");
      write(key, cent, refs(rows));
    }
    if (personKey === "kvPerson") {
      // UPSTREAM: the official Vorberechnungen use the payroll refund lines as soon as E2001203 is present
      const kvAmLohn = amounts.has(FELDER.kvAn.kennung);
      const meldungFields: [FieldKey, (payload: (typeof kvMeldungen)[number]["payload"]) => number][] = [
        ["kvMeldungBasis", ({ kv_basis_cent }) => kv_basis_cent],
        ["kvMeldungMitKrankengeld", krankengeldCent],
        ["kvMeldungPv", ({ pv_cent }) => pv_cent],
        [kvAmLohn ? "kvAnErstattet" : "kvMeldungErstattet", ({ erstattet_cent }) => erstattet_cent ?? 0],
        kvAmLohn
          ? [
              "kvAnErstattetOhneKrankengeld",
              ({ erstattet_cent, erstattet_mit_krankengeld_cent }) =>
                (erstattet_cent ?? 0) - (erstattet_mit_krankengeld_cent ?? 0),
            ]
          : [
              "kvMeldungErstattetMitKrankengeld",
              ({ erstattet_mit_krankengeld_cent }) => erstattet_mit_krankengeld_cent ?? 0,
            ],
        ["kvMeldungZuschuss", ({ zuschuss_cent }) => zuschuss_cent ?? 0],
        ["kvMeldungWahl", ({ wahl_cent }) => wahl_cent ?? 0],
      ];
      for (const [key, value] of meldungFields) {
        const rows = kvMeldungen.filter(({ payload }) => value(payload));
        const cent = sumBy(rows, ({ payload }) => value(payload));
        if (roundEuro(cent, FELDER[key].round) === 0) continue;
        write(personKey, "PersonA", refs(kvMeldungen));
        write(key, cent, refs(rows));
      }
    }
  }

  const versicherungLimit = jahr >= 2024 ? 99 : 50;
  positiveAmounts(
    versicherungen.filter(({ payload }) => payload.art === "bu"),
    versicherungLimit,
    "Berufs- und Erwerbsunfähigkeitsversicherungen",
    "versicherungBuText",
    "versicherungBuBetrag",
    "versicherungBuSum",
  );
  positiveAmounts(
    versicherungen.filter(({ payload }) => payload.art === "unfall_haftpflicht_risiko"),
    versicherungLimit,
    "Unfall-, Haftpflicht- und Risikoversicherungen",
    "versicherungRisikoText",
    "versicherungRisikoBetrag",
    "versicherungRisikoSum",
  );

  if (mobilitaetsantrag) {
    const ref = refs(wege.filter(({ payload }) => payload.km_pkw + payload.km_oepnv >= 21));
    write("mobAntrag", true, ref);
    write("mobPerson", "PersonA", ref);
    write("mobLohn", true, ref);
    write("mobBetrieb", 2, ref);
  }

  write("unterfallart", "10");
  write("vorgang", "01");
  write("stnr13", profile?.stnr13, { profile: "stnr13" });
  write("idnr", person?.idnr, { profile: "person.idnr" });
  write("jahr", jahr);
  write("absName", person && `${person.vorname} ${person.name}`.slice(0, 45), { profile: "person" });
  write("absStr", adresse && `${adresse.strasse} ${adresse.hausnr}${adresse.hausnr_zusatz ?? ""}`.slice(0, 30), {
    profile: `${prefix}.strasse`,
  });
  write("absPlz", adresse?.plz, { profile: `${prefix}.plz` });
  write("absOrt", adresse?.ort, { profile: `${prefix}.ort` });
  write("copyright", APP_NAME);
  write("ordNrArt", profile?.stnr13 ? "S" : "O", { profile: "stnr13" });
  write("bescheid", 1);
  write("artRueckuebermittlung", "INTERNET");
  trace.E0100081 = trace.ID!;
  for (const path of [
    "/DatenTeil[1]/Nutzdatenblock[1]/NutzdatenHeader[1]/Empfaenger[1]",
    "/NutzdatenHeader[1]/Empfaenger[1]",
  ]) {
    trace[path] = { klasse: "B", ref: { profile: "bufa" }, label: "Finanzamt" };
  }

  return { xmlFields, trace, herleitung: [...amounts.values(), ...quantities] };
}

export function assertOwnHerstellerId(herstellerId: string): void {
  if (BLOCKED_HERSTELLER_IDS.has(herstellerId))
    throw new Error("Sending requires an own Hersteller-ID (ERIC_HERSTELLER_ID)");
}

export function elsterXml({
  verfahren,
  datenart,
  testmerker,
  herstellerId,
  bloecke,
}: {
  verfahren: string;
  datenart: string;
  testmerker?: string;
  herstellerId: string;
  bloecke: { ticket: string; empfaenger: string; nutzdaten: string }[];
}): string {
  if (!/^\d{5}$/.test(herstellerId)) throw new Error("Hersteller-ID must have 5 digits");
  const nutzdatenbloecke = bloecke.map(
    ({ ticket, empfaenger, nutzdaten }) =>
      `<Nutzdatenblock><NutzdatenHeader version="11"><NutzdatenTicket>${escapeXml(ticket)}</NutzdatenTicket>` +
      `${empfaenger}<Hersteller><ProduktName>${APP_NAME}</ProduktName>` +
      `<ProduktVersion>${CLIENT_VERSION}</ProduktVersion></Hersteller><DatenLieferant>${APP_NAME}</DatenLieferant></NutzdatenHeader>` +
      `<Nutzdaten>${nutzdaten}</Nutzdaten></Nutzdatenblock>`,
  );
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Elster xmlns="http://www.elster.de/elsterxml/schema/v11">` +
    `<TransferHeader version="11"><Verfahren>${verfahren}</Verfahren><DatenArt>${datenart}</DatenArt><Vorgang>send-Auth</Vorgang>` +
    `${testmerker ? `<Testmerker>${testmerker}</Testmerker>` : ""}` +
    `<SigUser><Sig/></SigUser><Empfaenger id="L"><Ziel>CS</Ziel></Empfaenger><HerstellerID>${herstellerId}</HerstellerID>` +
    `<DatenLieferant>${APP_NAME}</DatenLieferant><Datei><Verschluesselung>CMSEncryptedData</Verschluesselung>` +
    "<Kompression>GZIP</Kompression><Erstellung><Eric><Version></Version></Eric></Erstellung></Datei>" +
    `<VersionClient>${CLIENT_VERSION}</VersionClient></TransferHeader>` +
    `<DatenTeil>${nutzdatenbloecke.join("")}</DatenTeil></Elster>`
  );
}

export function buildEst(
  jahr: SupportedTaxYear,
  input: EstEingaben,
  ticket: string,
  mode: EstMode,
  herstellerId: string = TEST_HERSTELLER_ID,
) {
  if (mode !== "validiere") assertOwnHerstellerId(herstellerId);
  const { xmlFields, trace } = mapEstFields(jahr, input);
  const xml = elsterXml({
    verfahren: "ElsterErklaerung",
    datenart: "ESt",
    testmerker: mode === "sende_test" ? "700000004" : undefined,
    herstellerId,
    bloecke: [
      {
        ticket,
        empfaenger: `<Empfaenger id="F">${escapeXml(input.profile.bufa)}</Empfaenger>`,
        nutzdaten:
          `<E10 version="${jahr}" xmlns="http://finkonsens.de/elster/elstererklaerung/est/e10/v${jahr}">` +
          `${render(xmlFields)}</E10>`,
      },
    ],
  });
  return { xml, trace };
}
