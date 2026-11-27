import { z } from "zod";
import { supportedTaxYearSchema } from "../steuer/jahreswerte";
import { xmlText } from "./xml-text";

const plzSchema = z.string().regex(/^(0[1-9]\d{3}|[1-9]\d{4})$/);
const ibanSchema = z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/);

export const ProfileSchema = z
  .strictObject({
    person: z.strictObject({
      idnr: z
        .string()
        .regex(/^\d{11}$/)
        .optional(),
      name: xmlText(25),
      vorname: xmlText(25),
      titel: xmlText(25).optional(),
      geburtsdatum: z.iso.date(),
    }),
    adresse: z.strictObject({
      strasse: xmlText(25),
      hausnr: z.string().regex(/^[0-9]{1,4}$/),
      hausnr_zusatz: xmlText(6).optional(),
      ergaenzung: xmlText(25).optional(),
      plz: plzSchema.optional(),
      plz_ausland: xmlText(12).optional(),
      // WHY: the XSD allows 25 from 2024 but only 20 for 2022/23; the year-specific cap belongs to the XML build
      ort: xmlText(25),
      staat: xmlText(25).optional(),
    }),
    telefon: xmlText(25).optional(),
    bufa: z.string().regex(/^\d{4}$/),
    stnr13: z
      .string()
      .regex(/^[0-9]{4}0[0-9]{8}$/)
      .optional(),
    fa_bisher_by_year: z.partialRecord(supportedTaxYearSchema, xmlText(999)).optional(),
    bank: z.strictObject({
      iban: ibanSchema.optional(),
      iban_ausland: ibanSchema.optional(),
      bic: z
        .string()
        .regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/)
        .optional(),
      inhaber: xmlText(25).optional(),
      keine: z.boolean(),
    }),
    religion: z.array(z.strictObject({ ab: z.iso.date(), code: z.string().regex(/^\d{2}$/) })),
    staetten: z.array(
      z.strictObject({
        id: z.string().min(1),
        label: xmlText(999),
        plz: plzSchema,
        ort: xmlText(25),
        strasse: xmlText(25),
      }),
    ),
  })
  .refine((profile) => !profile.stnr13 || profile.bufa === profile.stnr13.slice(0, 4), {
    message: "bufa must match the first four digits of stnr13",
    path: ["bufa"],
  });

export type Profile = z.infer<typeof ProfileSchema>;

export const ProfileStatusSchema = z.object({
  filled: z.record(z.string(), z.boolean()),
  staetten: z.array(z.object({ id: z.string(), label: z.string() })),
});

export type ProfileStatus = z.infer<typeof ProfileStatusSchema>;
