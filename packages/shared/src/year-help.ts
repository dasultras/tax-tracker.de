import {
  SPARER_PB,
  yearQuestions,
  type YearAnswer,
  type YearChoice,
  type YearField,
  type YearQuestion,
} from "./contracts/tax-year";
import { formatEuro } from "./euro";

export const yearAnswers = [
  [true, "Ja"],
  [false, "Nein"],
] as const;

export function answerText(field: YearField, answer: YearAnswer) {
  if (typeof answer === "number") return formatEuro(answer / 100);
  if (answer === false && field === SPARER_PB) return "Trifft nicht zu";
  return yearAnswers.find(([value]) => value === answer)?.[1] ?? "Offen";
}

export function undoAnswerLabel(field: YearChoice) {
  return `Antwort zurücknehmen · ${answerLabels[field]}`;
}

export const amountError = "Gib einen Betrag ab 0 € ein.";
export const kapCheckHint = "Wähle eine Prüfung für die Anlage KAP.";
export const progressTitle = "Beantwortete Bereiche";

export function progressLabel(open: readonly YearQuestion[]) {
  return `${yearQuestions.length - open.length} von ${yearQuestions.length}`;
}

export function skipLabel(answered: number) {
  return answered ? "Rest trifft nicht zu" : "Nichts davon trifft zu";
}

export const yearLabels = {
  beruf: "Beruf",
  kap: "Anlage KAP",
  elstam_freibetrag: "ELStAM-Freibetrag",
  "verlust.vortrag_festgestellt": "Verluste",
  antraege: "Weitere Anträge",
} satisfies Record<YearQuestion, string>;

export const answerLabels = {
  "kap.guenstiger": "Günstigerprüfung",
  "kap.ueberpruefung": "Steuerabzug prüfen lassen",
  [SPARER_PB]: "Pauschbetrag für übrige Erträge (€)",
  elstam_freibetrag: "ELStAM-Freibetrag eingetragen?",
  "verlust.vortrag_festgestellt": "Verlustvortrag laut Bescheid?",
  "antraege.verlustfeststellung": "Verlustvortrag feststellen",
  "verlust.verzicht_ruecktrag_gesamt": "Rücktragsverzicht (allgemein)",
  "verlust.verzicht_ruecktrag_so22": "Rücktragsverzicht (Leistungen)",
  "verlust.verzicht_ruecktrag_so23": "Rücktragsverzicht (Verkäufe)",
  "antraege.spar_zulage": "Arbeitnehmer-Sparzulage",
  "antraege.kist_kap": "Kirchensteuer (KAP)",
} satisfies Record<YearField, string>;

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
};

export const waiverHelp = {
  verzicht_ruecktrag_gesamt: "Der Verlust kann nur noch dein Einkommen in späteren Jahren mindern.",
  verzicht_ruecktrag_so22: "Verluste zählen nur für spätere Einkünfte aus solchen Leistungen (§ 22 Nr. 3 EStG).",
  verzicht_ruecktrag_so23: "Verluste zählen nur für spätere Gewinne aus privaten Veräußerungen (§ 23 EStG).",
};

export const answerHelp = {
  "kap.guenstiger": kapHelp.guenstiger,
  "kap.ueberpruefung": kapHelp.ueberpruefung,
  [SPARER_PB]:
    "Nur den genutzten Sparer-Pauschbetrag für hier nicht erklärte Erträge angeben. Bei Günstigerprüfung 0 €.",
  "antraege.verlustfeststellung": requestHelp.verlustfeststellung,
  "verlust.verzicht_ruecktrag_gesamt": waiverHelp.verzicht_ruecktrag_gesamt,
  "verlust.verzicht_ruecktrag_so22": waiverHelp.verzicht_ruecktrag_so22,
  "verlust.verzicht_ruecktrag_so23": waiverHelp.verzicht_ruecktrag_so23,
  "antraege.spar_zulage": requestHelp.spar_zulage,
  "antraege.kist_kap": requestHelp.kist_kap,
} satisfies Partial<Record<YearField, string>>;
