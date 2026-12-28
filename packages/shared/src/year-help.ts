import type { YearQuestion } from "./contracts/tax-year";

export const yearLabels = {
  beruf: "Beruf",
  kap: "Anlage KAP",
  elstam_freibetrag: "ELStAM-Freibetrag",
  "verlust.vortrag_festgestellt": "Verluste",
} satisfies Record<YearQuestion, string>;

export const requestLabels = {
  spar_zulage: "Arbeitnehmer-Sparzulage beantragen",
  kist_kap: "Kirchensteuer auf Kapitalerträge festsetzen lassen",
  guenstiger: "Günstigerprüfung beantragen",
  verlustfeststellung: "Verlustvortrag feststellen lassen",
};

export const kapHelp = {
  guenstiger: "Gib alle Kapitalerträge an. Das Finanzamt prüft, ob dein persönlicher Steuertarif günstiger ist.",
  ueberpruefung:
    "Das Finanzamt prüft den Abzug der Bank, etwa wenn du den Sparer-Pauschbetrag nicht voll genutzt hast.",
};

export const requestHelp = {
  spar_zulage: "Das Finanzamt prüft deinen Anspruch auf eine Zulage für vermögenswirksame Leistungen.",
  kist_kap:
    "Das Finanzamt berechnet die Kirchensteuer, wenn die Bank sie trotz Kirchensteuerpflicht nicht abgezogen hat.",
  verlustfeststellung: "Das Finanzamt stellt den verbleibenden Verlust für spätere Jahre fest.",
  guenstiger: kapHelp.guenstiger,
} satisfies Record<keyof typeof requestLabels, string>;

export const waiverHelp = {
  verzicht_ruecktrag_gesamt: "Der Verlust kann nur noch dein Einkommen in späteren Jahren mindern.",
  verzicht_ruecktrag_so22: "Die Verluste zählen nur für spätere Einkünfte aus solchen Leistungen (§ 22 Nr. 3 EStG).",
  verzicht_ruecktrag_so23: "Die Verluste zählen nur für spätere Gewinne aus privaten Veräußerungen (§ 23 EStG).",
};
