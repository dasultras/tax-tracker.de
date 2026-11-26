import type { Entry } from "@tax-tracker/shared/contracts/entry";

export const entryGroupDefaults = {
  n: "offen",
  kap: "kap.bescheinigung",
  so: "so.veraeusserung",
  sa: "sa.kirchensteuer",
  vor: "vor.kv_meldung",
  est1a: "est1a.lohnersatz",
} as const satisfies Record<string, Entry["kind"]>;

export type EntryGroup = keyof typeof entryGroupDefaults;
export type BelegFilter = "alle" | EntryGroup | Entry["kind"];

export function isEntryGroup(value: unknown): value is EntryGroup {
  return typeof value === "string" && Object.hasOwn(entryGroupDefaults, value);
}
