const euroFormat = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** `1482.5` wird zu `1.482,50` (ohne Währungszeichen, für Spalten mit eigener Einheit). */
export function formatAmount(value: number): string {
  return euroFormat.format(value);
}

/** `1482.5` wird zu `1.482,50 €` mit geschütztem Leerzeichen. */
export function formatEuro(value: number): string {
  return `${euroFormat.format(value)} €`;
}

/** ISO-Datum `2025-03-03` wird zu `03.03.2025`. */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(`${iso}T00:00:00Z`));
}

/** Monat (0 bis 11) eines ISO-Datums, ohne Zeitzonenabhängigkeit. */
export function monthOf(iso: string): number {
  return Number(iso.slice(5, 7)) - 1;
}

/** `plural(1, "Beleg", "Belege")` wird zu `1 Beleg`, sonst `n Belege`. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export const filingTypeLabel = {
  pflicht: "Pflichtveranlagung",
  antrag: "Antragsveranlagung",
} as const;
