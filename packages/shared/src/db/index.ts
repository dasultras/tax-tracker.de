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
  client.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

  return drizzle(client, { schema });
}

export function migrateDatabase(database: AppDatabase): void {
  migrate(database, { migrationsFolder: migrationsDirectory });
  // WHY: scrub client IPs stored in sessions before IP stripping was enabled
  database.update(schema.session).set({ ipAddress: null }).where(isNotNull(schema.session.ipAddress)).run();
}
