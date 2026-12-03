import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { isNotNull } from "drizzle-orm";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { migrationsDirectory } from "./paths";
import * as schema from "./schema";

export type AppDatabase = BunSQLiteDatabase<typeof schema> & { $client: Database };

export function createDatabase(databasePath: string): AppDatabase {
  if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });

  const client = new Database(databasePath, { create: true, strict: true });
  client.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

  return drizzle(client, { schema });
}

export function migrateDatabase(database: AppDatabase, migrationsFolder = migrationsDirectory): void {
  // WHY: SQLite ignores drizzle-kit's PRAGMA foreign_keys=OFF inside the migrator's transaction, so table recreates would cascade deletes
  database.$client.exec("PRAGMA foreign_keys = OFF");
  try {
    migrate(database, { migrationsFolder });
    const violations = database.$client.query("PRAGMA foreign_key_check").all();
    if (violations.length) throw new Error(`Migrations left foreign key violations: ${JSON.stringify(violations)}`);
  } finally {
    database.$client.exec("PRAGMA foreign_keys = ON");
  }
  // WHY: scrub client IPs stored in sessions before IP stripping was enabled
  database.update(schema.session).set({ ipAddress: null }).where(isNotNull(schema.session.ipAddress)).run();
}
