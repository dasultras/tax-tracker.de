import "server-only";
import { parseLegalEnv, type LegalEnvResult } from "@tax-tracker/shared/env";
import { connection } from "next/server";
import { cache } from "react";

let lastWarned: string | undefined;

export const loadLegalConfig = cache(async (): Promise<LegalEnvResult> => {
  await connection();
  const result = parseLegalEnv(process.env);
  if (result.status === "invalid") {
    const fields = result.invalidFields.join(", ");
    if (fields !== lastWarned) {
      lastWarned = fields;
      console.warn(`[legal] invalid env: ${fields}`);
    }
  }
  return result;
});
