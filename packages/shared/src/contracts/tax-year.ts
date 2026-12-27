import { z } from "zod";
import { xmlText } from "./xml-text";

// INVARIANT: new years start with this value, and it must never be sent to the Finanzamt.
export const BERUF_PLACEHOLDER = "Nicht angegeben";

export const YearAngabenSchema = z
  .strictObject({
    beruf: xmlText(25),
    antraege: z.strictObject({
      spar_zulage: z.boolean().optional(),
      kist_kap: z.boolean().optional(),
      verlustfeststellung: z.boolean().optional(),
    }),
    elstam_freibetrag: z.boolean(),
    ergaenzend: z.enum(["keine", "nicht_erklaerbar", "abweichend", "vertieft", "mehrere"]),
    ergaenzend_text: xmlText(999).optional(),
    belege_nachgereicht: z.boolean(),
    krypto_ausserhalb_frist_cent: z.int().min(0).max(99_999_999_999_999).optional(),
    kap: z.strictObject({
      guenstiger: z.boolean(),
      ueberpruefung: z.boolean(),
      sparer_pb_nicht_erklaert_cent: z.int().nonnegative().optional(),
    }),
    verlust: z.strictObject({
      vortrag_festgestellt: z.boolean(),
      verzicht_ruecktrag_gesamt: z.boolean(),
      verzicht_ruecktrag_so22: z.boolean(),
      verzicht_ruecktrag_so23: z.boolean(),
    }),
  })
  .refine((angaben) => angaben.ergaenzend !== "keine" || angaben.ergaenzend_text === undefined, {
    message: "ergaenzend_text requires ergaenzend",
    path: ["ergaenzend_text"],
  })
  .refine((angaben) => angaben.ergaenzend === "keine" || angaben.ergaenzend_text !== undefined, {
    message: "ergaenzend requires ergaenzend_text",
    path: ["ergaenzend_text"],
  });

export type YearAngaben = z.infer<typeof YearAngabenSchema>;

export const defaultAngaben: YearAngaben = {
  beruf: BERUF_PLACEHOLDER,
  antraege: {},
  elstam_freibetrag: false,
  ergaenzend: "keine",
  belege_nachgereicht: false,
  kap: { guenstiger: false, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};
