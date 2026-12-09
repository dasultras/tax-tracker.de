import type { Entry } from "@tax-tracker/shared/contracts/entry";

export const entryGroupDefaults = {
  n: "offen",
  kap: "kap.bescheinigung",
  so: "so.veraeusserung",
  sa: "sa.kirchensteuer",
  vor: "vor.kv_meldung",
  est1a: "est1a.lohnersatz",
} as const satisfies Record<string, Entry["kind"]>;

export const nachweisFilters = {
  "ohne-eintrag": "Ohne Eintrag",
  "belegdatei-fehlt": "Belegdatei fehlt",
} as const;

export type EntryGroup = keyof typeof entryGroupDefaults;
export type NachweisFilter = keyof typeof nachweisFilters;
export type BelegFilter = "alle" | EntryGroup | NachweisFilter | Entry["kind"];

export function isEntryGroup(value: unknown): value is EntryGroup {
  return typeof value === "string" && Object.hasOwn(entryGroupDefaults, value);
}

export function isNachweisFilter(value: unknown): value is NachweisFilter {
  return typeof value === "string" && Object.hasOwn(nachweisFilters, value);
}
