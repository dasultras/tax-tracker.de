import type { YearQuestion } from "./contracts/tax-year";

export const yearLabels = {
  beruf: "Beruf",
  kap: "Anlage KAP",
  elstam_freibetrag: "ELStAM-Freibetrag",
  "verlust.vortrag_festgestellt": "Verluste",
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
  spar_zulage: "Das Finanzamt prüft deinen Anspruch auf eine Zulage für vermögenswirksame Leistungen.",
  kist_kap:
    "Fehlt der Abzug der Bank trotz Kirchensteuerpflicht, setzt das Finanzamt die Kirchensteuer auf Kapitalerträge fest.",
  verlustfeststellung: "Das Finanzamt stellt den verbleibenden Verlust für spätere Jahre fest.",
  guenstiger: kapHelp.guenstiger,
} satisfies Record<keyof typeof requestLabels, string>;

export const waiverHelp = {
  verzicht_ruecktrag_gesamt: "Der Verlust kann nur noch dein Einkommen in späteren Jahren mindern.",
  verzicht_ruecktrag_so22: "Verluste zählen nur für spätere Einkünfte aus solchen Leistungen (§ 22 Nr. 3 EStG).",
  verzicht_ruecktrag_so23: "Verluste zählen nur für spätere Gewinne aus privaten Veräußerungen (§ 23 EStG).",
};
