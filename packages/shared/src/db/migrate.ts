import { existsSync } from "node:fs";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { createDatabase } from "./index";
import { databasePath, migrationsDirectory } from "./paths";

if (existsSync(migrationsDirectory)) {
  const database = createDatabase(databasePath);

  try {
    migrate(database, { migrationsFolder: migrationsDirectory });
    console.log("Database migrations applied.");
  } finally {
    database.$client.close();
  }
} else {
  console.log("No migrations to apply.");
}
