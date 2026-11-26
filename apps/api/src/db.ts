import { createDatabase } from "@tax-tracker/shared/db";
import { databasePath } from "@tax-tracker/shared/db/paths";

export const database = createDatabase(databasePath);
