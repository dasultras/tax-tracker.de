import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { xmlText } from "./xml-text";

const plzSchema = z.string().regex(/^(0[1-9]\d{3}|[1-9]\d{4})$/);
const ibanSchema = z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/);

const personSchema = z.strictObject({
  idnr: z
    .string()
    .regex(/^\d{11}$/)
    .optional(),
  name: xmlText(25),
  vorname: xmlText(25),
  titel: xmlText(25).optional(),
  geburtsdatum: z.iso.date(),
});

const adresseSchema = z.strictObject({
  strasse: xmlText(25),
  hausnr: z.string().regex(/^[0-9]{1,4}$/),
  hausnr_zusatz: xmlText(6).optional(),
  ergaenzung: xmlText(25).optional(),
  plz: plzSchema.optional(),
  plz_ausland: xmlText(12).optional(),
  // WHY: the XSD allows 25 from 2024 but only 20 for 2022/23; the year-specific cap belongs to the XML build
  ort: xmlText(25),
  staat: xmlText(25).optional(),
});

const bankSchema = z.strictObject({
  iban: ibanSchema.optional(),
  iban_ausland: ibanSchema.optional(),
  bic: z
    .string()
    .regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/)
    .optional(),
  inhaber: xmlText(25).optional(),
  keine: z.boolean(),
});

const bufaSchema = z.string().regex(/^\d{4}$/);

const staetteSchema = z.strictObject({
  id: z.string().min(1),
  label: xmlText(999),
  plz: plzSchema,
  ort: xmlText(25),
  strasse: xmlText(25),
  von: z.iso.date(),
  bis: z.iso.date().optional(),
  ki_name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, "must be single-line text")
    .optional(),
});

export const NonEmptyStringSchema = z.string().min(1);
export const CommuteDistanceSchema = z.strictObject({
  staette_id: NonEmptyStringSchema,
  wohnort_id: NonEmptyStringSchema.optional(),
  km: z.int().nonnegative(),
});
export type CommuteDistance = z.infer<typeof CommuteDistanceSchema>;

const staettePeriodValid = ({ von, bis }: { von?: string; bis?: string }) => !von || !bis || von <= bis;
const staettePeriodInvalid = { message: "bis must not be before von", path: ["bis"] };

// UPSTREAM: ERiC rule 101100053 rejects an address without postcode unless a country is given
const hasPostcodeOrCountry = ({ plz, staat }: z.infer<typeof adresseSchema>) =>
  plz !== undefined || staat !== undefined;
const missingPostcode = { message: "plz is required unless staat is set", path: ["plz"] };
const previousAddress = adresseSchema.extend({ id: z.string().min(1), bis: z.iso.date() });
function uniqueAddresses(rows: { id: string; bis?: string }[], ctx: z.RefinementCtx) {
  for (const key of ["id", "bis"] as const) {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const value = row[key];
      if (!value) return;
      if (seen.has(value)) ctx.addIssue({ code: "custom", path: [index, key], message: "duplicate " + key });
      seen.add(value);
    });
  }
}

const profileShape = {
  person: personSchema,
  adresse: adresseSchema.refine(hasPostcodeOrCountry, missingPostcode),
  fruehere_adressen: z
    .array(previousAddress.refine(hasPostcodeOrCountry, missingPostcode))
    .superRefine(uniqueAddresses)
    .optional(),
  telefon: xmlText(25).optional(),
  bufa: bufaSchema,
  stnr13: z
    .string()
    .regex(/^[0-9]{4}0[0-9]{8}$/)
    .optional(),
  fa_bisher_by_year: z.partialRecord(supportedTaxYearSchema, xmlText(999)).optional(),
  bank: bankSchema.refine((bank) => bank.keine || bank.iban !== undefined || bank.iban_ausland !== undefined, {
    message: "iban or iban_ausland is required unless keine is set",
    path: ["iban"],
  }),
  religion: z.array(z.strictObject({ ab: z.iso.date(), code: z.string().regex(/^\d{2}$/) })),
  staetten: z.array(staetteSchema.refine(staettePeriodValid, staettePeriodInvalid)),
};

const bufaMatchesStnr13 = (profile: { bufa?: string; stnr13?: string }) =>
  !profile.stnr13 || !profile.bufa || profile.bufa === profile.stnr13.slice(0, 4);
const bufaMismatch = { message: "bufa must match the first four digits of stnr13", path: ["bufa"] };

export const ProfileSchema = z.strictObject(profileShape).refine(bufaMatchesStnr13, bufaMismatch);

export type Profile = z.infer<typeof ProfileSchema>;

export const ProfileDraftSchema = z
  .strictObject({
    ...profileShape,
    person: personSchema.partial({ name: true, vorname: true, geburtsdatum: true }),
    adresse: adresseSchema.partial({ strasse: true, hausnr: true, ort: true }),
    fruehere_adressen: z
      .array(previousAddress.partial({ strasse: true, hausnr: true, ort: true, bis: true }))
      .superRefine(uniqueAddresses)
      .optional(),
    bufa: bufaSchema.optional(),
    bank: bankSchema,
    staetten: z.array(staetteSchema.partial({ von: true }).refine(staettePeriodValid, staettePeriodInvalid)),
  })
  .refine(bufaMatchesStnr13, bufaMismatch);

export type ProfileDraft = z.infer<typeof ProfileDraftSchema>;

export function missingProfileBlocks(profile: ProfileDraft): Set<string> {
  return new Set(ProfileSchema.safeParse(profile).error?.issues.map(({ path }) => String(path[0])));
}

export const ProfileStatusSchema = z.object({
  wohnorte: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string(),
        von: z.iso.date().optional(),
        bis: z.iso.date().optional(),
      }),
    )
    .optional(),
  filled: z.record(z.string(), z.boolean()),
  staetten: z.array(
    z.object({ id: z.string(), name: z.string(), von: z.iso.date().optional(), bis: z.iso.date().optional() }),
  ),
});

export function staetteKiName(staette: { ki_name?: string }, index: number): string {
  return staette.ki_name ?? `Stätte ${index + 1}`;
}

export type ProfileStatus = z.infer<typeof ProfileStatusSchema>;
