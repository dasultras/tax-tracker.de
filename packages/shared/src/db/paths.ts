import { fileURLToPath } from "node:url";
import { parseEnv } from "../env";

const env = parseEnv(process.env);

export const databasePath =
  env.DATABASE_PATH ?? fileURLToPath(new URL("../../../../data/tax-tracker.sqlite", import.meta.url));
export const documentsPath =
  env.DOCUMENTS_PATH ?? fileURLToPath(new URL("../../../../data/documents", import.meta.url));
export const migrationsDirectory = fileURLToPath(new URL("../../drizzle/", import.meta.url));
