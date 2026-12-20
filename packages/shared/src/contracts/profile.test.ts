import { expect, test } from "bun:test";
import { type ProfileDraft, missingProfileBlocks, ProfileDraftSchema, ProfileSchema, staetteKiName } from "./profile";

const profile = {
  person: { idnr: "12345678901", name: "Muster", vorname: "Max", geburtsdatum: "2000-01-31" },
  adressen: [{ id: "home", strasse: "Hauptstraße", hausnr: "12", hausnr_zusatz: "a", plz: "46535", ort: "Dinslaken" }],
  bufa: "5104",
  stnr13: "5104012345678",
  fa_bisher_by_year: { 2024: "Finanzamt Münster" },
  bank: { iban: "DE89370400440532013000", keine: false },
  religion: [{ ab: "2022-01-01", code: "03" }],
  staetten: [
    { id: "s1", label: "Betrieb", plz: "46535", ort: "Dinslaken", strasse: "Werkstraße 1", von: "2020-01-01" },
  ],
};

test("accepts a complete profile", () => {
  expect(ProfileSchema.parse(profile)).toEqual(profile);
});

test("accepts a first-time filer without stnr13", () => {
  expect(ProfileSchema.safeParse({ ...profile, stnr13: undefined, bufa: "5301" }).success).toBe(true);
});

test("requires bufa to match the stnr13 prefix", () => {
  const result = ProfileSchema.safeParse({ ...profile, bufa: "5301" });
  expect(result.error?.issues[0]?.path).toEqual(["bufa"]);
});

test.each([
  ["hausnr with letter", { adressen: [{ ...profile.adressen[0]!, hausnr: "12a" }] }],
  ["hausnr over 4 digits", { adressen: [{ ...profile.adressen[0]!, hausnr: "12345" }] }],
  ["plz starting with 00", { adressen: [{ ...profile.adressen[0]!, plz: "00123" }] }],
  ["name over 25 chars", { person: { ...profile.person, name: "A".repeat(26) } }],
  ["hausnr_zusatz over 6 chars", { adressen: [{ ...profile.adressen[0]!, hausnr_zusatz: "abcdefg" }] }],
  ["idnr with 10 digits", { person: { ...profile.person, idnr: "1234567890" } }],
  ["stnr13 without 0 at position 5", { stnr13: "5104112345678" }],
  ["bufa with 3 digits", { bufa: "510", stnr13: undefined }],
  ["fa_bisher for 2026", { fa_bisher_by_year: { 2026: "Finanzamt Münster" } }],
  ["unknown key", { extra: true }],
])("rejects %s", (_, patch) => {
  expect(ProfileSchema.safeParse({ ...profile, ...patch }).success).toBe(false);
});

test("requires an IBAN in a complete profile unless there is no bank account", () => {
  expect(missingProfileBlocks({ ...profile, bank: { keine: false } })).toEqual(new Set(["bank"]));
  expect(missingProfileBlocks({ ...profile, bank: { keine: true } })).toEqual(new Set());
});

test("requires a postcode unless the address is abroad", () => {
  const { plz: _, ...withoutPlz } = profile.adressen[0]!;
  expect(missingProfileBlocks({ ...profile, adressen: [withoutPlz] })).toEqual(new Set(["adressen"]));
  expect(ProfileSchema.safeParse({ ...profile, adressen: [withoutPlz] }).error?.issues[0]?.path).toEqual([
    "adressen",
    0,
    "plz",
  ]);
  expect(
    missingProfileBlocks({ ...profile, adressen: [{ ...withoutPlz, plz_ausland: "1010", staat: "Österreich" }] }),
  ).toEqual(new Set());
  expect(ProfileDraftSchema.safeParse({ ...profile, adressen: [withoutPlz] }).success).toBe(true);
});

test("accepts a draft that misses ELSTER-mandatory fields", () => {
  const draft = {
    person: { vorname: "Max" },
    adressen: [{ id: "home" }],
    bank: { keine: false },
    religion: [],
    staetten: [],
  };
  expect(ProfileDraftSchema.parse(draft)).toEqual(draft);
  expect(missingProfileBlocks(draft)).toEqual(new Set(["person", "adressen", "bufa", "bank"]));
  expect(ProfileDraftSchema.parse(profile)).toEqual(profile);
});

test.each([
  ["impossible date", { person: { geburtsdatum: "2000-02-31" } }],
  ["bufa not matching stnr13", { bufa: "5301", stnr13: "5104012345678" }],
  ["incomplete religion row", { religion: [{ code: "03" }] }],
  ["unknown key", { person: { extra: true } }],
])("rejects a draft with %s", (_, patch) => {
  const draft = { person: {}, adressen: [{ id: "home" }], bank: { keine: false }, religion: [], staetten: [] };
  expect(ProfileDraftSchema.safeParse({ ...draft, ...patch }).success).toBe(false);
});

test("requires the employment start of a Tätigkeitsstätte only in a complete profile", () => {
  const { von: _, ...withoutStart } = profile.staetten[0]!;
  expect(ProfileDraftSchema.safeParse({ ...profile, staetten: [withoutStart] }).success).toBe(true);
  expect(missingProfileBlocks({ ...profile, staetten: [withoutStart] })).toEqual(new Set(["staetten"]));
});

test("rejects a Tätigkeitsstätte that ends before it starts", () => {
  const ended = { ...profile.staetten[0]!, von: "2024-06-01", bis: "2024-05-31" };
  expect(ProfileDraftSchema.safeParse({ ...profile, staetten: [ended] }).error?.issues[0]?.path).toEqual([
    "staetten",
    0,
    "bis",
  ]);
});

test("shows the KI name of a Tätigkeitsstätte or its position", () => {
  expect(staetteKiName({ ki_name: "Hauptjob" }, 0)).toBe("Hauptjob");
  expect(staetteKiName({}, 2)).toBe("Stätte 3");
});

const withKiName = (ki_name: string) => ({ ...profile, staetten: [{ ...profile.staetten[0]!, ki_name }] });

test("accepts any single-line KI name", () => {
  expect(ProfileSchema.safeParse(withKiName("Hauptjob – Büro 🏢")).success).toBe(true);
  expect(ProfileSchema.safeParse(withKiName("Haupt\njob")).success).toBe(false);
});

test("validates periods at original indices and keeps ambiguous drafts readable", () => {
  const home = profile.adressen[0]!;
  const old = { ...home, id: "old", bis: "2024-02-29" };
  const paths = (adressen: ProfileDraft["adressen"]) =>
    ProfileSchema.safeParse({ ...profile, adressen }).error?.issues.map((i) => i.path.join("."));
  const draft = { ...profile, adressen: [home, { id: "old" }] };
  expect(ProfileDraftSchema.parse(draft)).toEqual(draft);
  expect(missingProfileBlocks(draft)).toEqual(new Set(["adressen"]));
  expect(paths([])).toEqual(["adressen"]);
  expect(paths([old])).toEqual(["adressen"]);
  expect(paths([home, { ...home, id: "second" }])).toEqual(["adressen.0.bis", "adressen.1.bis"]);
  expect(paths([home, { ...old, id: home.id }])).toContain("adressen.1.id");
  expect(paths([home, old, { ...old, id: "another" }])).toContain("adressen.2.bis");
  expect(paths([{ ...home, von: old.bis }, old])).toContain("adressen.0.von");
  expect(paths([home, { ...old, bis: "9999-12-31" }])).toContain("adressen.1.bis");
  expect(paths([home, { ...old, plz: undefined }])).toContain("adressen.1.plz");
  expect(paths([home, { ...old, plz: undefined, staat: "Belgien", von: old.bis }])).toBeUndefined();
  expect(ProfileDraftSchema.safeParse({ ...profile, adressen: [{ ...old, von: "2024-03-01" }] }).success).toBe(false);
});
