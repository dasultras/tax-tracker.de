import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { byEnd, lastDay, type Wohnort } from "../steuer/kalender";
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
  wohnort_id: NonEmptyStringSchema,
  km: z.int().nonnegative(),
});
export type CommuteDistance = z.infer<typeof CommuteDistanceSchema>;

const staettePeriodValid = ({ von, bis }: { von?: string; bis?: string }) => !von || !bis || von <= bis;
const staettePeriodInvalid = { message: "bis must not be before von", path: ["bis"] };

// UPSTREAM: ERiC rule 101100053 rejects an address without postcode unless a country is given
const hasPostcodeOrCountry = ({ plz, staat }: z.infer<typeof adresseSchema>) =>
  plz !== undefined || staat !== undefined;
const missingPostcode = { message: "plz is required unless staat is set", path: ["plz"] };
export const AddressSchema = adresseSchema.refine(hasPostcodeOrCountry, missingPostcode);
export const AddressDraftSchema = adresseSchema.partial();
export type AddressDraft = z.infer<typeof AddressDraftSchema>;
const period = { id: NonEmptyStringSchema, von: z.iso.date().optional(), bis: z.iso.date().optional() };

function uniqueIds(rows: Wohnort[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  rows.forEach(({ id }, index) => {
    if (seen.has(id)) ctx.addIssue({ code: "custom", path: [index, "id"], message: "Doppelte Adress-ID." });
    seen.add(id);
  });
}

function checkAddressPeriods(rows: Wohnort[], ctx: z.RefinementCtx) {
  const open = rows.filter((row) => !row.bis);
  if (!open.length) ctx.addIssue({ code: "custom", message: "Eine aktuelle Adresse fehlt." });
  let previous: string | undefined;
  const ordered = rows.map((row, index) => ({ row, index })).toSorted((a, b) => byEnd(a.row, b.row));
  for (const { row, index } of ordered) {
    if (!row.bis && open.length > 1)
      ctx.addIssue({
        code: "custom",
        path: [index, "bis"],
        message: "Nur eine Adresse kann aktuell sein. Ergänze bei einer Adresse das Ende.",
      });
    if (row.bis && row.bis === previous)
      ctx.addIssue({ code: "custom", path: [index, "bis"], message: "Dieses Ende ist bereits vergeben." });
    if (row.bis === lastDay)
      ctx.addIssue({ code: "custom", path: [index, "bis"], message: "Wähle ein früheres Ende." });
    if (previous && row.von && row.von <= previous)
      ctx.addIssue({
        code: "custom",
        path: [index, "von"],
        message: "Dieser Zeitraum überschneidet sich mit einer anderen Adresse. Prüf Beginn und Ende.",
      });
    if (row.bis) previous = row.bis;
  }
}

const profileShape = {
  person: personSchema,
  adressen: z
    .array(AddressSchema.safeExtend(period).refine(staettePeriodValid, staettePeriodInvalid))
    .superRefine(uniqueIds)
    .superRefine(checkAddressPeriods),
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

export const ProfileDraftFields = z.strictObject({
  ...profileShape,
  person: personSchema.partial({ name: true, vorname: true, geburtsdatum: true }),
  adressen: z
    .array(AddressDraftSchema.extend(period).refine(staettePeriodValid, staettePeriodInvalid))
    .superRefine(uniqueIds),
  bufa: bufaSchema.optional(),
  bank: bankSchema,
  staetten: z.array(staetteSchema.partial({ von: true }).refine(staettePeriodValid, staettePeriodInvalid)),
});
export const ProfileDraftSchema = ProfileDraftFields.refine(bufaMatchesStnr13, bufaMismatch);

export const ProfileInputSchema = ProfileDraftSchema.safeExtend({
  adressen: ProfileDraftSchema.shape.adressen.superRefine(checkAddressPeriods),
});
export type ProfileDraft = z.infer<typeof ProfileDraftSchema>;

export function missingProfileBlocks(profile: ProfileDraft): Set<string> {
  return new Set(ProfileSchema.safeParse(profile).error?.issues.map(({ path }) => String(path[0])));
}

export const ProfileStatusSchema = z.object({
  wohnorte: z
    .array(
      z.object({
        id: NonEmptyStringSchema,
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
