const euroFormat = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatAmount(value: number): string {
  return euroFormat.format(value);
}

export function formatEuro(value: number): string {
  return `${euroFormat.format(value)} €`;
}

const GERMAN = /^(-?)([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;
const DECIMAL_POINT = /^(-?)(\d+)\.(\d{1,2})$/;

export function parseEuro(input: string): number {
  const value = input.trim();
  const match = GERMAN.exec(value) ?? DECIMAL_POINT.exec(value);
  if (!match) throw new Error("Invalid euro amount");

  const [, sign, euros = "", cents = ""] = match;
  const total = Number(euros.replaceAll(".", "")) * 100 + Number(cents.padEnd(2, "0"));
  if (!Number.isSafeInteger(total)) throw new Error("Euro amount out of range");

  return sign && total ? -total : total;
}
