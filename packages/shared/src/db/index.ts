import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";

export function createDatabase(databasePath: string): BunSQLiteDatabase<typeof schema> & { $client: Database } {
  if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });

  const client = new Database(databasePath, { create: true, strict: true });
  client.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

  return drizzle(client, { schema });
}
