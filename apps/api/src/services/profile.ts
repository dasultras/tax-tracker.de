import {
  AddressDraftSchema,
  CommuteDistanceSchema,
  NonEmptyStringSchema,
  missingProfileBlocks,
  ProfileDraftFields,
  ProfileDraftSchema,
  ProfileSchema,
  staetteKiName,
  type Profile,
  type ProfileDraft,
  type ProfileStatus,
} from "@tax-tracker/shared/contracts/profile";
import { open, seal } from "@tax-tracker/shared/crypto";
import { profiles } from "@tax-tracker/shared/db/schema";
import { aktuelleAdresse, lastDay, wohnortZeitraeume } from "@tax-tracker/shared/steuer/kalender";
import { parseEnv } from "@tax-tracker/shared/env";
import { database } from "../db";
import { calculateDistances, routingAddress, type Route } from "./addresses";
import { checkValue, type EricCheckKind } from "./eric";

export type FieldError = { path: string; message: string };

const { DATA_KEY } = parseEnv(process.env);

const CHECK_MESSAGES: Record<EricCheckKind, string> = {
  bufa: "ELSTER kennt diese Finanzamtsnummer nicht.",
  idnr: "Diese Steuer-ID ist ungültig. Prüf die 11 Ziffern.",
  iban: "Diese IBAN ist ungültig. Prüf Länderkennung und Ziffern.",
  bic: "Diese BIC ist ungültig.",
};

function dataKey(): Uint8Array {
  if (!DATA_KEY) throw new Error("DATA_KEY is not configured");
  return DATA_KEY;
}

function aad(userId: string): string {
  return `profiles:${userId}`;
}

const cachedDistance = CommuteDistanceSchema.extend({ fingerprint: NonEmptyStringSchema.regex(/^v\d+:[a-f0-9]{64}$/) });
const StoredProfileSchema = ProfileDraftSchema.safeExtend({
  legacy_wohnort_id: NonEmptyStringSchema,
  commute_distances: cachedDistance.array().optional(),
});
const LegacyProfileSchema = ProfileDraftFields.omit({ adressen: true }).extend({
  adresse: AddressDraftSchema,
  fruehere_adressen: AddressDraftSchema.extend({
    id: NonEmptyStringSchema,
    bis: ProfileDraftFields.shape.adressen.element.shape.bis,
  })
    .array()
    .optional(),
  commute_distances: cachedDistance.partial({ wohnort_id: true }).array().optional(),
});
type StoredProfile = ReturnType<typeof StoredProfileSchema.parse>;

function snapshot(db: Pick<typeof database, "query">, userId: string) {
  return db.query.profiles.findFirst({ where: (profile, { eq }) => eq(profile.userId, userId) }).sync()?.dataEnc;
}

function decode(blob: Uint8Array, userId: string): StoredProfile {
  const raw: unknown = JSON.parse(Buffer.from(open(blob, dataKey(), aad(userId))).toString("utf8"));
  if (typeof raw === "object" && raw && "adressen" in raw) return StoredProfileSchema.parse(raw);
  const { adresse, fruehere_adressen: history = [], commute_distances, ...profile } = LegacyProfileSchema.parse(raw);
  const homes = new Map(history.map((row) => [row.id, row]));
  const dated = history.filter((row) => row.bis);
  if (homes.size !== history.length || new Set(dated.map((row) => row.bis)).size !== dated.length)
    throw new Error("Invalid address history");
  let id = "aktuell";
  for (let suffix = 2; homes.has(id); suffix++) id = "aktuell-" + suffix;
  const current = { ...adresse, id };
  homes.set(id, current);
  const periods = wohnortZeitraeume([...dated, current]);
  const adressen = periods.map((period) => ({ ...homes.get(period.id), ...period }));
  if (periods.at(-1)?.id !== id) adressen.push({ ...current, von: undefined, bis: undefined });
  return StoredProfileSchema.parse({
    ...profile,
    legacy_wohnort_id: id,
    adressen: [...adressen, ...history.filter((row) => !row.bis)],
    commute_distances: commute_distances?.map((row) => ({ ...row, wohnort_id: row.wohnort_id ?? id })),
  });
}

function project({ commute_distances = [], legacy_wohnort_id, ...profile }: StoredProfile) {
  return {
    profile,
    legacyWohnortId: legacy_wohnort_id,
    commuteDistances: commute_distances.map(({ staette_id, wohnort_id, km }) => ({ staette_id, wohnort_id, km })),
  };
}

export function readProfile(db: Pick<typeof database, "query">, userId: string) {
  const blob = snapshot(db, userId);
  return blob ? project(decode(blob, userId)) : { profile: null, legacyWohnortId: null, commuteDistances: [] };
}

export type ProfileSnapshot = ReturnType<typeof readProfile>;

export async function getProfile(userId: string): Promise<ProfileDraft | null> {
  return readProfile(database, userId).profile;
}

export function getCompleteProfile({ profile }: ProfileSnapshot): Profile | null {
  return ProfileSchema.safeParse(profile).data ?? null;
}

export async function checkProfile({ bufa, person, bank }: ProfileDraft): Promise<FieldError[]> {
  const checks: Array<[path: string, kind: EricCheckKind, value: string | undefined]> = [
    ["bufa", "bufa", bufa],
    ["person.idnr", "idnr", person.idnr],
  ];
  if (!bank.keine) {
    checks.push(
      ["bank.iban", "iban", bank.iban],
      ["bank.iban_ausland", "iban", bank.iban_ausland],
      ["bank.bic", "bic", bank.bic],
    );
  }
  const results = await Promise.all(
    checks.map(async ([path, kind, value]) =>
      value === undefined || (await checkValue(kind, value)) ? [] : [{ path, message: CHECK_MESSAGES[kind] }],
    ),
  );
  return results.flat();
}

function writeProfile(db: Pick<typeof database, "insert">, userId: string, profile: StoredProfile): StoredProfile {
  const stored = profile.bank.keine ? { ...profile, bank: { keine: true } } : profile;
  const dataEnc = seal(JSON.stringify(stored), dataKey(), aad(userId));
  db.insert(profiles)
    .values({ userId, dataEnc })
    .onConflictDoUpdate({ target: profiles.userId, set: { dataEnc, updatedAt: new Date() } })
    .run();
  return stored;
}

export function saveProfile(userId: string, profile: ProfileDraft): ProfileDraft {
  const legacy_wohnort_id = readProfile(database, userId).legacyWohnortId ?? aktuelleAdresse(profile.adressen)!.id;
  return project(writeProfile(database, userId, { ...profile, legacy_wohnort_id })).profile;
}

function deletedLegacyIdErrors(previous: StoredProfile | undefined, profile: ProfileDraft): FieldError[] {
  if (!previous || previous.adressen.some(({ id }) => id === previous.legacy_wohnort_id)) return [];
  const index = profile.adressen.findIndex(({ id }) => id === previous.legacy_wohnort_id);
  return index === -1
    ? []
    : [
        {
          path: `adressen.${index}.id`,
          message: "Die Kennung einer entfernten Adresse kann nicht wiederverwendet werden.",
        },
      ];
}

type SaveWebProfileResult =
  | { kind: "saved"; data: ReturnType<typeof project> }
  | { kind: "conflict" }
  | { kind: "invalid"; reason: "identity" | "eric"; errors: FieldError[] };

export async function saveWebProfile(userId: string, profile: ProfileDraft): Promise<SaveWebProfileResult> {
  const before = snapshot(database, userId);
  const previous = before ? decode(before, userId) : undefined;
  const identityErrors = deletedLegacyIdErrors(previous, profile);
  if (identityErrors.length > 0) return { kind: "invalid", reason: "identity", errors: identityErrors };
  const ericErrors = await checkProfile(profile);
  if (ericErrors.length > 0) return { kind: "invalid", reason: "eric", errors: ericErrors };
  const legacy_wohnort_id = previous?.legacy_wohnort_id ?? aktuelleAdresse(profile.adressen)!.id;
  const known = new Map(previous?.commute_distances?.map(({ fingerprint, km }) => [fingerprint, km]));
  const homes = new Map(profile.adressen.map((row) => [row.id, row]));
  const workplaces = new Map<string, ProfileDraft["staetten"][number] | null>();
  for (const row of profile.staetten) workplaces.set(row.id, workplaces.has(row.id) ? null : row);
  const pairs = new Map<
    string,
    { wohnort_id: string; staette_id: string; fingerprint: string; until: string; route: Route }
  >();
  for (const home of wohnortZeitraeume(profile.adressen)) {
    const from = routingAddress(homes.get(home.id)!);
    if (!from) continue;
    for (const work of workplaces.values()) {
      if (!work || (home.bis && work.von && home.bis < work.von) || (work.bis && home.von && work.bis < home.von))
        continue;
      const to = routingAddress(work);
      if (!to) continue;
      const route: Route = [from, to];
      const fingerprint = "v1:" + Bun.CryptoHasher.hash("sha256", JSON.stringify(route), "hex");
      const until = [home.bis, work.bis].toSorted()[0] ?? lastDay;
      pairs.set(JSON.stringify([home.id, work.id]), {
        wohnort_id: home.id,
        staette_id: work.id,
        fingerprint,
        until,
        route,
      });
    }
  }
  const ordered = [...pairs.values()].toSorted(
    (a, b) =>
      b.until.localeCompare(a.until) ||
      a.staette_id.localeCompare(b.staette_id) ||
      a.wohnort_id.localeCompare(b.wohnort_id),
  );
  const jobs = new Map<string, Route>();
  for (const { fingerprint, route } of ordered) {
    if (!known.has(fingerprint)) jobs.set(fingerprint, route);
  }
  const fresh = await calculateDistances(jobs);
  const commute_distances = ordered.flatMap(({ staette_id, wohnort_id, fingerprint }) => {
    const km = known.get(fingerprint) ?? fresh.get(fingerprint);
    return km === undefined ? [] : [{ staette_id, wohnort_id, fingerprint, km }];
  });
  return database.transaction(
    (tx): SaveWebProfileResult => {
      const current = snapshot(tx, userId);
      if (before ? !current || !Buffer.from(before).equals(current) : current) return { kind: "conflict" };
      return {
        kind: "saved",
        data: project(writeProfile(tx, userId, { ...profile, legacy_wohnort_id, commute_distances })),
      };
    },
    { behavior: "immediate" },
  );
}

export async function getProfileStatus(userId: string): Promise<ProfileStatus> {
  const { profile, legacyWohnortId } = readProfile(database, userId);
  const missing = profile ? missingProfileBlocks(profile) : new Set<string>();
  const complete = (block: string) => profile !== null && !missing.has(block);
  return {
    ...(profile
      ? {
          wohnorte: wohnortZeitraeume(profile.adressen, legacyWohnortId).map((period, index) => ({
            ...period,
            name: period.bis ? `Früherer Wohnort ${index + 1}` : "Aktueller Wohnort",
          })),
        }
      : {}),
    filled: {
      person: complete("person"),
      adresse: complete("adressen"),
      bufa: complete("bufa"),
      "person.idnr": profile?.person.idnr !== undefined,
      telefon: profile?.telefon !== undefined,
      stnr13: profile?.stnr13 !== undefined,
      bank: complete("bank"),
      religion: (profile?.religion.length ?? 0) > 0,
      staetten: complete("staetten") && (profile?.staetten.length ?? 0) > 0,
    },
    staetten:
      profile?.staetten.map((staette, index) => ({
        id: staette.id,
        name: staetteKiName(staette, index),
        von: staette.von,
        bis: staette.bis,
      })) ?? [],
  };
}
