import type { ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { REDACTED } from "./entries";
import { profileRedactionValues } from "./tax-validation";

const GAP = "[^\\p{L}\\p{N}]*";
const HUMP = "\0";

// WHY: "Müller", "Mueller" and a decomposed "Müller" must compare equal; origin maps each folded character back to its source range.
function fold(text: string) {
  const origin: Array<[start: number, end: number]> = [];
  let folded = "";
  let previous = "";
  for (const { 0: char, index } of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const hump = /^\p{Ll}/u.test(previous) && /^\p{Lu}/u.test(char) ? HUMP : "";
    const plain = char
      .normalize("NFKD")
      .toLowerCase()
      .replace(/([aou])\u0308/g, "$1e")
      .replaceAll("ß", "ss")
      .replace(/\p{M}/gu, "");
    folded += hump + plain;
    while (origin.length < folded.length) origin.push([index, index + char.length]);
    previous = char;
  }
  return { folded, origin };
}

function valuePattern(folded: string, wholeWord = false): string | undefined {
  const words = folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const compact = words.join("");
  // WHY: single characters, short numbers and years are not identifying on their own but common in titles.
  if (/^(?:.?|\d{1,3}|(?:19|20)\d\d)$/u.test(compact)) return undefined;
  // WHY: a postcode or tax office number can equal an amount, which has to stay readable.
  if (/^\d{4,5}$/.test(compact))
    return `(?<!\\d|€\\s?|(?<!\\p{L})euro?\\s?)${compact}(?!\\d|[.,]\\d\\d(?!\\d)|\\s?(?:€|euro?(?!\\p{L})))`;
  const edge = (char: string) => (/\d/.test(char) ? "\\d" : "\\p{L}");
  const bounded = (pattern: string) => `(?<!${edge(compact[0]!)})${pattern}(?!${edge(compact.at(-1)!)})`;
  const exact = words.map((word) => [...word].join(`${HUMP}?`)).join(GAP);
  // WHY: short values such as "Jan" or "Ulm" would otherwise hit "Januar" or "Schulmappe".
  if (compact.length < 6) return bounded(compact.length > 2 && /\p{L}$/u.test(compact) ? `${exact}(?:er|s)?` : exact);
  const spaced = bounded([...compact].join(GAP));
  return wholeWord ? spaced : `(?:${exact}|${spaced})`;
}

function alternativeSpellings({ person, telefon, stnr13, bank, staetten }: ProfileDraft): string[] {
  const [year, month, day] = person.geburtsdatum?.split("-") ?? [];
  const account = bank.iban?.startsWith("DE") ? bank.iban.slice(-10) : "";
  const phone = telefon
    ?.replace(/^\s*(?:\+|00)\s*49/, "")
    .replace(/\D/g, "")
    .replace(/^0+/, "");
  return [
    ...[person.name, person.vorname].flatMap(
      (name) => name?.split(/[\s-]+/).filter((part) => part.length >= 4) ?? [],
    ),
    ...staetten.map(({ strasse }) => strasse.replace(/\s*\d+\s*\p{L}?$/u, "")),
    ...(year ? [`${Number(day)}.${Number(month)}.${year}`] : []),
    account,
    account.replace(/^0+/, ""),
    ...(phone ? ["", "0", "49", "490", "0049"].map((prefix) => prefix + phone) : []),
    // UPSTREAM: tax assessments print two or three digits of the tax office (Hesse pads two with a zero) before the last eight.
    ...(stnr13
      ? ["", stnr13.slice(2, 4), stnr13.slice(1, 4), `0${stnr13.slice(2, 4)}`].map((office) => office + stnr13.slice(5))
      : []),
  ];
}

function profilePatterns(profile: ProfileDraft): string[] {
  const patterns: Array<string | undefined> = [];
  // WHY: workplace names can be everyday words, so they only match as whole words.
  for (const { label } of profile.staetten) patterns.push(valuePattern(fold(label).folded, true));
  const withoutLabels = { ...profile, staetten: profile.staetten.map((staette) => ({ ...staette, label: "" })) };
  const abbreviate = (folded: string) => folded.replace(/strasse(?!\p{L})/gu, "str");
  for (const value of [...profileRedactionValues(withoutLabels), ...alternativeSpellings(profile)]) {
    const { folded } = fold(value);
    patterns.push(valuePattern(folded), valuePattern(abbreviate(folded)));
  }
  for (const { strasse = "", hausnr, hausnr_zusatz = "" } of profile.adressen) {
    if (!hausnr) continue;
    const suffix = [...fold(hausnr_zusatz).folded.replace(/[^\p{L}\p{N}]/gu, "")].join(GAP);
    const { folded } = fold(strasse);
    for (const street of [valuePattern(folded), valuePattern(abbreviate(folded))]) {
      if (street) patterns.push(`${street}${GAP}${hausnr}(?:${GAP}${suffix}(?![\\p{L}\\d]))?(?!\\d)`);
    }
  }
  return patterns.filter((pattern) => pattern !== undefined);
}

export function createRedactor(profiles: ProfileDraft[]): (text: string) => string {
  const patterns = [...new Set(profiles.flatMap(profilePatterns))].map((pattern) => new RegExp(pattern, "gu"));
  return (text) => {
    const { folded, origin } = fold(text);
    const spans = patterns.flatMap((pattern) =>
      Array.from(folded.matchAll(pattern), ({ 0: match, index }) => ({
        start: origin[index]![0],
        end: origin[index + match.length - 1]![1],
      })),
    );
    let sanitized = "";
    let cursor = 0;
    for (const { start, end } of spans.toSorted((a, b) => a.start - b.start)) {
      if (start >= cursor) sanitized += text.slice(cursor, start) + REDACTED;
      cursor = Math.max(cursor, end);
    }
    return sanitized + text.slice(cursor);
  };
}
