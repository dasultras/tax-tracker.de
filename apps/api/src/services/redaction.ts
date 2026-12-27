import type { ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { REDACTED } from "./entries";
import { profileRedactionValues } from "./tax-validation";

const GAP = "[^\\p{L}\\p{N}]*";
const HUMP = "\0";
const LATIN: Record<string, string> = {
  ø: "o",
  å: "a",
  ß: "ss",
  ł: "l",
  đ: "d",
  ð: "d",
  ı: "i",
  æ: "ae",
  œ: "oe",
  þ: "th",
  ħ: "h",
  ŋ: "n",
  ŧ: "t",
};

// WHY: "Müller", "Mueller" and decomposed umlauts must compare equal; origin maps each folded character back to its source range.
function fold(text: string) {
  const variants = [LATIN];
  const decomposed = text.normalize("NFKD");
  if (/ø/iu.test(decomposed)) variants.push({ ...LATIN, ø: "oe" });
  if (/a\u030a/iu.test(decomposed)) variants.push(...variants.map((letters) => ({ ...letters, å: "aa" })));
  return variants.map((letters) => {
    const origin: Array<[start: number, end: number]> = [];
    let folded = "";
    let previous = "";
    for (const { 0: char, index } of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
      const hump = /^\p{Ll}/u.test(previous) && /^\p{Lu}/u.test(char) ? HUMP : "";
      const plain = char
        .normalize("NFKD")
        .toLowerCase()
        .replace(/([aou])\u0308/g, "$1e")
        .replaceAll("a\u030a", "å")
        .replace(/\p{M}/gu, "");
      folded += hump + (letters[plain] ?? plain);
      while (origin.length < folded.length) origin.push([index, index + char.length]);
      previous = char;
    }
    return { folded, origin };
  });
}

const spelled = (word: string) => [...word].join(`${HUMP}?`);

function valuePattern(folded: string, wholeWord = false): string | undefined {
  const value = folded.replaceAll(HUMP, "");
  const words = value.match(/[\p{L}\p{N}]+/gu) ?? [];
  const compact = words.join("");
  // WHY: single characters, short numbers and years are not identifying on their own but common in titles.
  if (!compact || (!wholeWord && /^(?:.|\d{1,3}|(?:19|20)\d\d)$/u.test(compact))) return undefined;
  // WHY: a postcode or tax office number can equal an amount, which has to stay readable.
  if (/^\d{4,5}$/.test(compact))
    return `(?<!\\d|€\\s?|(?<!\\p{L})euro?\\s?)${words.join(GAP)}(?!\\d|[.,]\\d\\d(?!\\d)|\\s?(?:€|euro?(?!\\p{L})))`;
  const before = /^\d/.test(compact) ? "\\d" : "\\p{L}";
  const after = /\d$/.test(compact) ? "\\d" : "\\p{L}";
  const ending = !wholeWord && /\p{L}{3}$/u.test(compact) ? "(?:er|s)?" : "";
  const bounded = (pattern: string) => `(?<!${before})${pattern}${ending}(?!${after})`;
  // WHY: "1&1" must not hit a date such as 1.1.2024.
  if (/^\d{1,3}$/.test(compact)) return bounded(RegExp.escape(/\d(?:.*\d)?/.exec(value)![0]));
  // WHY: short values such as "Jan" or "C&A" would otherwise hit "Januar" or "ca.".
  if (compact.length < 6) return bounded(words.map(spelled).join("[^\\p{L}\\p{N}]+"));
  const spaced = bounded([...compact].join(GAP));
  return wholeWord ? spaced : `(?:${spaced}|${spelled(compact)})`;
}

function streetSpellings(value: string) {
  return fold(value).flatMap(({ folded }) => {
    const short = folded.replace(/str(?:asse)?(?!\p{L})/gu, "str");
    const long = short.replace(/str(?!\p{L})/gu, "strasse");
    return [valuePattern(short, short !== long), valuePattern(long)];
  });
}

function alternativeSpellings({ person, telefon, stnr13, bank, staetten }: ProfileDraft): string[] {
  const { name = "", vorname = "" } = person;
  const firstNames = vorname.split(/[\s-]+/);
  // WHY: particles such as "von" or "der" would blank ordinary titles.
  const lastNames = [name, ...name.split(/[\s-]+/).filter((part) => part.length >= 4)];
  const [year, month, day] = person.geburtsdatum?.split("-") ?? [];
  const account = bank.iban?.startsWith("DE") ? bank.iban.slice(-10) : "";
  const phone = telefon
    ?.replace(/^\s*(?:\+|00)\s*49/, "")
    .replace(/\D/g, "")
    .replace(/^0+/, "");
  return [
    ...firstNames,
    ...lastNames,
    ...firstNames.flatMap((first) => lastNames.flatMap((last) => [`${first} ${last}`, `${last} ${first}`])),
    ...staetten.map(({ strasse }) => strasse.replace(/\s*\d+\s*\p{L}?(?:\s*[-/+]\s*(?:\d+\s*\p{L}?|\p{L}))*$/u, "")),
    ...(year ? [`${Number(day)}.${Number(month)}.${year}`] : []),
    account,
    account.replace(/^0+/, ""),
    ...(phone ? ["", "0", "00", "49", "490", "0049"].map((prefix) => prefix + phone) : []),
    // UPSTREAM: tax assessments print two or three digits of the tax office (Hesse pads two with a zero) before the last eight.
    ...(stnr13
      ? ["", stnr13.slice(2, 4), stnr13.slice(1, 4), `0${stnr13.slice(2, 4)}`].map((office) => office + stnr13.slice(5))
      : []),
  ];
}

function profilePatterns(profile: ProfileDraft): string[] {
  const patterns: Array<string | undefined> = [];
  // WHY: workplace names can be everyday words, so they only match as whole words.
  for (const { label } of profile.staetten) {
    for (const { folded } of fold(label)) patterns.push(valuePattern(folded, true));
  }
  const withoutLabels = { ...profile, staetten: profile.staetten.map((staette) => ({ ...staette, label: "" })) };
  for (const value of [...profileRedactionValues(withoutLabels), ...alternativeSpellings(profile)]) {
    patterns.push(...streetSpellings(value));
  }
  for (const { strasse = "", hausnr, hausnr_zusatz = "" } of profile.adressen) {
    if (!hausnr) continue;
    const letters = fold(hausnr_zusatz)
      .map(({ folded }) => [...folded.replace(/[^\p{L}\p{N}]/gu, "")].join(GAP))
      .join("|");
    const suffix = letters && `(?:${GAP}(?:${letters})(?![\\p{L}\\d]))?`;
    for (const street of streetSpellings(strasse)) {
      if (street) patterns.push(`${street}${GAP}${hausnr}${suffix}(?!\\d)`);
    }
  }
  return patterns.filter((pattern) => pattern !== undefined);
}

export function createRedactor(profiles: ProfileDraft[]): (text: string) => string {
  const patterns = [...new Set(profiles.flatMap(profilePatterns))].map((pattern) => new RegExp(pattern, "gu"));
  return (text) => {
    const spans = fold(text).flatMap(({ folded, origin }) =>
      patterns.flatMap((pattern) =>
        Array.from(folded.matchAll(pattern), ({ 0: match, index }) => ({
          start: origin[index]![0],
          end: origin[index + match.length - 1]![1],
        })),
      ),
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
