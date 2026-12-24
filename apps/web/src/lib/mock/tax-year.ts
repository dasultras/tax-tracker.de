import type { Entry } from "@tax-tracker/shared/contracts/entry";

export type Herkunft = Entry["herkunft"];

export const STEUERJAHR = 2025;

export const HERKUNFT: Record<Herkunft, { titel: string; beschreibung: string }> = {
  beleg: { titel: "Beleg", beschreibung: "Aus einem hochgeladenen Beleg gelesen" },
  nutzer: { titel: "Angabe", beschreibung: "Von dir im Chat oder in der Web-App angegeben" },
  geschaetzt: { titel: "Geschätzt", beschreibung: "Unsicher gelesen, bitte prüfen" },
  edaten: { titel: "ELSTER", beschreibung: "Aus deinen Daten beim Finanzamt übernommen" },
};

export interface Stammfeld {
  feld: string;
  titel: string;
  /** Maskierte Anzeige, `null` wenn noch nichts eingetragen ist */
  anzeige: string | null;
}

export const STAMMFELDER: readonly Stammfeld[] = [
  { feld: "E0100201", titel: "Name", anzeige: "L•••••" },
  { feld: "E0100301", titel: "Vorname", anzeige: "M•••" },
  { feld: "E0100401", titel: "Geburtsdatum", anzeige: "••.••.1993" },
  { feld: "E0100081", titel: "Identifikationsnummer", anzeige: "•• ••• ••• 417" },
  { feld: "E0102102", titel: "IBAN", anzeige: "DE•• •••• •••• •••• •••• 48" },
];
