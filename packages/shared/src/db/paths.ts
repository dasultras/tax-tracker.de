import { fileURLToPath } from "node:url";
import { parseEnv } from "../env";

export const databasePath =
  parseEnv(process.env).DATABASE_PATH ?? fileURLToPath(new URL("../../../../data/tax-tracker.sqlite", import.meta.url));
export const defaultDocumentsPath = fileURLToPath(new URL("../../../../data/documents", import.meta.url));
export const migrationsDirectory = fileURLToPath(new URL("../../drizzle/", import.meta.url));
