export type Bundesland =
  "BW" | "BY" | "BE" | "BB" | "HB" | "HH" | "HE" | "MV" | "NI" | "NW" | "RP" | "SL" | "SN" | "ST" | "SH" | "TH";

const bufaPrefixes: Record<string, Bundesland> = {
  "10": "SL",
  "11": "BE",
  "21": "SH",
  "22": "HH",
  "23": "NI",
  "24": "HB",
  "26": "HE",
  "27": "RP",
  "28": "BW",
  "30": "BB",
  "31": "ST",
  "32": "SN",
  "40": "MV",
  "41": "TH",
  "50": "NW",
  "51": "NW",
  "52": "NW",
  "53": "NW",
  "90": "BY",
  "91": "BY",
  "92": "BY",
};

export function bundeslandAusBufa(bufa: string | undefined): Bundesland | undefined {
  return bufa && /^\d{4}$/.test(bufa) ? bufaPrefixes[bufa.slice(0, 2)] : undefined;
}

// Bad Wimpfen (74206, kath.) pays 9% despite BW; relevant when #42 computes church tax.
export function kirchensteuersatzPct(bufa: string | undefined): 8 | 9 | undefined {
  const land = bundeslandAusBufa(bufa);
  if (!land) return undefined;
  return land === "BW" || land === "BY" ? 8 : 9;
}

const plzPrefixes: Record<string, Bundesland> = {
  "02": "SN",
  "08": "SN",
  "09": "SN",
  "16": "BB",
  "18": "MV",
  "24": "SH",
  "25": "SH",
  "32": "NW",
  "39": "ST",
  "40": "NW",
  "41": "NW",
  "44": "NW",
  "45": "NW",
  "46": "NW",
  "52": "NW",
  "54": "RP",
  "58": "NW",
  "61": "HE",
  "67": "RP",
  "72": "BW",
  "73": "BW",
  "77": "BW",
  "79": "BW",
  "80": "BY",
  "81": "BY",
  "82": "BY",
  "83": "BY",
  "84": "BY",
  "85": "BY",
  "91": "BY",
  "92": "BY",
  "93": "BY",
  "94": "BY",
  "95": "BY",
  "98": "TH",
  "99": "TH",
};

export function bundeslandAusPlz(plz: string | undefined): Bundesland | undefined {
  return plz && /^\d{5}$/.test(plz) ? plzPrefixes[plz.slice(0, 2)] : undefined;
}

export const bufaPlzHinweis =
  "Deine Postleitzahl und dein gewähltes Finanzamt liegen in verschiedenen Bundesländern. Nach einem Umzug gilt das neue Wohnsitz-Finanzamt.";
