import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDatabase } from "./index";

test("opens SQLite through Drizzle with foreign keys enabled", () => {
  const database = createDatabase(":memory:");

  try {
    expect(database.get(sql`select 1 as value`)).toEqual([1]);
    expect(database.get(sql`PRAGMA foreign_keys`)).toEqual([1]);
  } finally {
    database.$client.close();
  }
});
