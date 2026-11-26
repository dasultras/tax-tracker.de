import { ProfileSchema, type Profile, type ProfileStatus } from "@tax-tracker/shared/contracts/profile";
import { open, seal } from "@tax-tracker/shared/crypto";
import { profiles } from "@tax-tracker/shared/db/schema";
import { parseEnv } from "@tax-tracker/shared/env";
import { database } from "../db";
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

export async function getProfile(userId: string): Promise<Profile | null> {
  const row = await database.query.profiles.findFirst({ where: (profile, { eq }) => eq(profile.userId, userId) });
  if (!row) return null;
  return ProfileSchema.parse(JSON.parse(Buffer.from(open(row.dataEnc, dataKey(), aad(userId))).toString("utf8")));
}

export async function checkProfile({ bufa, person, bank }: Profile): Promise<FieldError[]> {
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
  const errors = results.flat();
  if (!bank.keine && !bank.iban && !bank.iban_ausland) {
    errors.push({ path: "bank.iban", message: "Gib eine IBAN an oder wähle „Keine Bankverbindung“." });
  }
  return errors;
}

export function saveProfile(userId: string, profile: Profile): Profile {
  const stored = profile.bank.keine ? { ...profile, bank: { keine: true } } : profile;
  const dataEnc = seal(JSON.stringify(stored), dataKey(), aad(userId));
  database
    .insert(profiles)
    .values({ userId, dataEnc })
    .onConflictDoUpdate({ target: profiles.userId, set: { dataEnc, updatedAt: new Date() } })
    .run();
  return stored;
}

export async function getProfileStatus(userId: string): Promise<ProfileStatus> {
  const profile = await getProfile(userId);
  const filled = profile !== null;
  return {
    filled: {
      person: filled,
      adresse: filled,
      bufa: filled,
      "person.idnr": profile?.person.idnr !== undefined,
      telefon: profile?.telefon !== undefined,
      stnr13: profile?.stnr13 !== undefined,
      bank: profile !== null && (profile.bank.keine || Boolean(profile.bank.iban ?? profile.bank.iban_ausland)),
      religion: (profile?.religion.length ?? 0) > 0,
      staetten: (profile?.staetten.length ?? 0) > 0,
    },
    staetten: profile?.staetten.map(({ id, label }) => ({ id, label })) ?? [],
  };
}
