import { yearQuestions, type YearQuestion } from "./contracts/tax-year";

export const yearAnswers = [
  [null, "Offen"],
  [true, "Ja"],
  [false, "Nein"],
] as const;

export const kapReviewLabel = "Steuerabzug prüfen lassen";
export const progressTitle = "Beantwortete Bereiche";

export function progressLabel(open: readonly YearQuestion[]) {
  return `${yearQuestions.length - open.length} von ${yearQuestions.length}`;
}

export function skipLabel(answered: number) {
  return answered ? "Rest trifft nicht zu" : "Trifft nicht zu";
}

export const yearLabels = {
  beruf: "Beruf",
  kap: "Anlage KAP",
  elstam_freibetrag: "ELStAM-Freibetrag",
  "verlust.vortrag_festgestellt": "Verluste",
  antraege: "Weitere Anträge",
} satisfies Record<YearQuestion, string>;

export const requestLabels = {
  spar_zulage: "Arbeitnehmer-Sparzulage",
  kist_kap: "Kirchensteuer (KAP)",
  guenstiger: "Günstigerprüfung",
  verlustfeststellung: "Verlustvortrag feststellen",
};

export const kapHelp = {
  guenstiger: "Gib alle Kapitalerträge an. Das Finanzamt prüft, ob dein persönlicher Steuertarif günstiger ist.",
  ueberpruefung: "Sparer-Pauschbetrag nicht voll genutzt? Das Finanzamt prüft den Steuerabzug der Bank.",
};

export const requestHelp = {
  spar_zulage:
    "Für vermögenswirksame Leistungen zählen Anlageform und zu versteuerndes Einkommen. Prüfe, ob du der Datenübermittlung beim Anbieter zugestimmt hast.",
  kist_kap:
    "Fehlt die fällige Kirchensteuer, gib die einbehaltene Kapitalertragsteuer an. Hat die Bank Kirchensteuer abgezogen, ist der Antrag freiwillig.",
  verlustfeststellung: "Das Finanzamt stellt den verbleibenden Verlust für spätere Jahre fest.",
  guenstiger: kapHelp.guenstiger,
} satisfies Record<keyof typeof requestLabels, string>;

export const waiverHelp = {
  verzicht_ruecktrag_gesamt: "Der Verlust kann nur noch dein Einkommen in späteren Jahren mindern.",
  verzicht_ruecktrag_so22: "Verluste zählen nur für spätere Einkünfte aus solchen Leistungen (§ 22 Nr. 3 EStG).",
  verzicht_ruecktrag_so23: "Verluste zählen nur für spätere Gewinne aus privaten Veräußerungen (§ 23 EStG).",
};
