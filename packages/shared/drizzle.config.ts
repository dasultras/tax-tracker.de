import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "drizzle-kit";
import { databasePath, migrationsDirectory } from "./src/db/paths";

export default defineConfig({
  dialect: "sqlite",
  schema: fileURLToPath(new URL("./src/db/schema.ts", import.meta.url)),
  out: relative(process.cwd(), migrationsDirectory),
  dbCredentials: { url: databasePath },
});
