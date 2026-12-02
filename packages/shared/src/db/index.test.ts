import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createDatabase, migrateDatabase } from "./index";

test("opens SQLite through Drizzle with foreign keys enabled", () => {
  const database = createDatabase(":memory:");

  try {
    expect(database.get(sql`select 1 as value`)).toEqual([1]);
    expect(database.get(sql`PRAGMA foreign_keys`)).toEqual([1]);
  } finally {
    database.$client.close();
  }
});

test("enforces tax table integrity after migrating", () => {
  const database = createDatabase(":memory:");
  const client = database.$client;

  try {
    migrateDatabase(database);
    client.run("insert into user (id, name, email) values ('u1', 'Max', 'max@example.com')");
    client.run("insert into tax_years (id, user_id, jahr, angaben) values ('y1', 'u1', 2024, '{}')");
    client.run(
      `insert into submissions (id, tax_year_id, mode, datenart, eingaben_sha256, ticket, eric_code, meldungen)
       values ('s1', 'y1', 'sende', 'ESt_2024', 'sha', 'ticket', 0, '[]')`,
    );

    expect(() => client.run("delete from tax_years where id = 'y1'")).toThrow("FOREIGN KEY constraint failed");
    expect(() =>
      client.run("insert into tax_years (id, user_id, jahr, angaben) values ('y2', 'u1', 2025, '{')"),
    ).toThrow("CHECK constraint failed: tax_years_angaben_json");
    expect(() => client.run("update submissions set mode = 'sende_live'")).toThrow("CHECK constraint failed");
    expect(() =>
      client.run(
        `insert into entries (id, tax_year_id, kind, titel, payload, herkunft, via)
         values ('e1', 'y1', 'offen', 'Beleg', 'kein json', 'nutzer', 'web')`,
      ),
    ).toThrow("CHECK constraint failed: entries_payload_json");
    expect(() =>
      client.run("insert into tax_years (id, user_id, jahr, angaben) values ('y3', 'u1', 2024, '{}')"),
    ).toThrow("UNIQUE constraint failed");

    client.run("delete from submissions");
    client.run("delete from user where id = 'u1'");
    expect(database.get(sql`select count(*) from tax_years`)).toEqual([0]);
  } finally {
    client.close();
  }
});

test("clears legacy session IP addresses on migrate", () => {
  const database = createDatabase(":memory:");
  const client = database.$client;

  try {
    migrateDatabase(database);
    client.run("insert into user (id, name, email) values ('u1', 'Max', 'max@example.com')");
    client.run(
      "insert into session (id, token, expires_at, ip_address, user_id) values ('s1', 'tok', 1700000000000, '192.0.2.1', 'u1')",
    );

    migrateDatabase(database);
    expect(database.get(sql`select ip_address from session where id = 's1'`)).toEqual([null]);
  } finally {
    client.close();
  }
});
