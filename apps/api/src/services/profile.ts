import {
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
import { wohnortZeitraeume } from "@tax-tracker/shared/steuer/kalender";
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

export function readProfile(db: Pick<typeof database, "query">, userId: string): ProfileDraft | null {
  const row = db.query.profiles.findFirst({ where: (profile, { eq }) => eq(profile.userId, userId) }).sync();
  if (!row) return null;
  return ProfileDraftSchema.parse(JSON.parse(Buffer.from(open(row.dataEnc, dataKey(), aad(userId))).toString("utf8")));
}

export async function getProfile(userId: string): Promise<ProfileDraft | null> {
  return readProfile(database, userId);
}

export function getCompleteProfile(userId: string): Profile | null {
  return ProfileSchema.safeParse(readProfile(database, userId)).data ?? null;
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

export function saveProfile(userId: string, profile: ProfileDraft): ProfileDraft {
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
  const missing = profile ? missingProfileBlocks(profile) : new Set<string>();
  const complete = (block: string) => profile !== null && !missing.has(block);
  return {
    ...(profile?.fruehere_adressen?.length
      ? {
          wohnorte: wohnortZeitraeume(profile.fruehere_adressen).map((period, index) => ({
            ...period,
            name: period.id ? `Früherer Wohnort ${index + 1}` : "Aktueller Wohnort",
          })),
        }
      : {}),
    filled: {
      person: complete("person"),
      adresse: complete("adresse") && complete("fruehere_adressen"),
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
