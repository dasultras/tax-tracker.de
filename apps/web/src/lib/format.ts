export { formatAmount, formatEuro } from "@tax-tracker/shared/euro";

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** ISO-Datum `2025-03-03` wird zu `03.03.2025`. */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(`${iso}T00:00:00Z`));
}

/** `plural(1, "Beleg", "Belege")` wird zu `1 Beleg`, sonst `n Belege`. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export const filingTypeLabel = {
  pflicht: "Pflichtveranlagung",
  antrag: "Antragsveranlagung",
} as const;
