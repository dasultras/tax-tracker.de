import { USER_NOT_RECEIVED_ERIC_CODE } from "@tax-tracker/shared/contracts/certificate";
import {
  CommuteDistanceSchema,
  NonEmptyStringSchema,
  missingProfileBlocks,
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

function aad(userId: string, ticket?: string): string {
  return ticket ? `submissions:${userId}:${ticket}` : `profiles:${userId}`;
}

export function sealSubmissionProfile(userId: string, ticket: string, profile: Profile): Uint8Array {
  return seal(JSON.stringify(profile), dataKey(), aad(userId, ticket));
}

const cachedDistance = CommuteDistanceSchema.extend({ fingerprint: NonEmptyStringSchema.regex(/^v\d+:[a-f0-9]{64}$/) });
const StoredProfileSchema = ProfileDraftSchema.safeExtend({
  bank: ProfileDraftSchema.shape.bank
    .extend({ iban_ausland: ProfileDraftSchema.shape.bank.shape.iban })
    .transform(({ iban_ausland, ...bank }) => {
      if (iban_ausland && (!bank.iban || (!bank.iban.startsWith("DE") && iban_ausland.startsWith("DE"))))
        bank.iban = iban_ausland;
      return bank;
    }),
  commute_distances: cachedDistance.array().optional(),
});
type StoredProfile = ReturnType<typeof StoredProfileSchema.parse>;

function snapshot(db: Pick<typeof database, "query">, userId: string) {
  return db.query.profiles.findFirst({ where: (profile, { eq }) => eq(profile.userId, userId) }).sync()?.dataEnc;
}

function decode(blob: Uint8Array, userId: string, ticket?: string): StoredProfile {
  return StoredProfileSchema.parse(
    JSON.parse(Buffer.from(open(blob, dataKey(), aad(userId, ticket))).toString("utf8")),
  );
}

function project({ commute_distances = [], ...profile }: StoredProfile) {
  return {
    profile,
    commuteDistances: commute_distances.map(({ staette_id, wohnort_id, km }) => ({ staette_id, wohnort_id, km })),
  };
}

function submissionProfiles(
  db: Pick<typeof database, "query">,
  userId: string,
  yearIds: string[],
  purpose: "year" | "redaction",
) {
  return db.query.submissions
    .findMany({
      columns: { ticket: true, profileEnc: true },
      where: (row, { and, eq, inArray, isNotNull, ne }) =>
        and(
          inArray(row.taxYearId, yearIds),
          eq(row.mode, "sende"),
          isNotNull(row.profileEnc),
          purpose === "year" ? ne(row.ericCode, USER_NOT_RECEIVED_ERIC_CODE) : undefined,
        ),
    })
    .sync()
    .map(({ ticket, profileEnc }) => decode(profileEnc!, userId, ticket));
}

export function readProfile(db: Pick<typeof database, "query">, userId: string, yearId?: string) {
  const submitted = yearId && submissionProfiles(db, userId, [yearId], "year")[0];
  if (submitted) return project(submitted);
  const blob = snapshot(db, userId);
  return blob ? project(decode(blob, userId)) : { profile: null, commuteDistances: [] };
}

export type ProfileSnapshot = ReturnType<typeof readProfile>;

export function profilesForRedaction(userId: string, db: Pick<typeof database, "query"> = database): ProfileDraft[] {
  const years = db.query.taxYears
    .findMany({
      columns: { id: true },
      where: (row, { eq }) => eq(row.userId, userId),
    })
    .sync();
  const submitted = submissionProfiles(
    db,
    userId,
    years.map(({ id }) => id),
    "redaction",
  );
  const { profile } = readProfile(db, userId);
  return profile ? [profile, ...submitted] : submitted;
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
    checks.push(["bank.iban", "iban", bank.iban], ["bank.bic", "bic", bank.bic]);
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

function bindUnassignedCommutes(userId: string, wohnortId: string): void {
  database.$client.run(
    "update entries set payload = json_set(payload, '$.wohnort_id', ?) where kind = 'n.wege' and json_extract(payload, '$.wohnort_id') is null and tax_year_id in (select id from tax_years where user_id = ?)",
    [wohnortId, userId],
  );
}

export function saveProfile(userId: string, profile: ProfileDraft): ProfileDraft {
  return database.transaction(
    (tx) => {
      const first = !snapshot(tx, userId);
      const stored = writeProfile(tx, userId, profile);
      if (first) bindUnassignedCommutes(userId, aktuelleAdresse(profile.adressen)!.id);
      return project(stored).profile;
    },
    { behavior: "immediate" },
  );
}

export async function saveWebProfile(userId: string, profile: ProfileDraft) {
  const before = snapshot(database, userId);
  const previous = before ? decode(before, userId) : undefined;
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
    (tx) => {
      const current = snapshot(tx, userId);
      if (before ? !current || !Buffer.from(before).equals(current) : current) return null;
      const stored = writeProfile(tx, userId, { ...profile, commute_distances });
      if (!before) bindUnassignedCommutes(userId, aktuelleAdresse(profile.adressen)!.id);
      return project(stored);
    },
    { behavior: "immediate" },
  );
}

export async function getProfileStatus(userId: string): Promise<ProfileStatus> {
  const { profile } = readProfile(database, userId);
  const missing = profile ? missingProfileBlocks(profile) : new Set<string>();
  const complete = (block: string) => profile !== null && !missing.has(block);
  return {
    profileComplete: profile !== null && missing.size === 0,
    ...(profile
      ? {
          wohnorte: wohnortZeitraeume(profile.adressen).map((period, index) => ({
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
