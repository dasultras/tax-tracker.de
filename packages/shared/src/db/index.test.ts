import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { createDatabase, migrateDatabase } from "./index";
import { migrationsDirectory } from "./paths";

type Journal = { entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[] };

function migrationsWith(statements: string): string {
  const folder = mkdtempSync(join(tmpdir(), "tax-tracker-migrations-"));
  cpSync(migrationsDirectory, folder, { recursive: true });
  const journalPath = join(folder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as Journal;
  const tag = "9999_test";
  const when = Math.max(...journal.entries.map((entry) => entry.when)) + 1;
  journal.entries.push({ idx: journal.entries.length, version: "6", when, tag, breakpoints: true });
  writeFileSync(journalPath, JSON.stringify(journal));
  writeFileSync(join(folder, `${tag}.sql`), statements);
  return folder;
}

test("opens SQLite through Drizzle with foreign keys and busy timeout", () => {
  const database = createDatabase(":memory:");

  try {
    expect(database.get(sql`select 1 as value`)).toEqual([1]);
    expect(database.get(sql`PRAGMA foreign_keys`)).toEqual([1]);
    expect(database.get(sql`PRAGMA busy_timeout`)).toEqual([5000]);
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

test("drops calendar-derived days from stored commute and homeoffice payloads", () => {
  const folder = mkdtempSync(join(tmpdir(), "tax-tracker-migrations-"));
  cpSync(migrationsDirectory, folder, { recursive: true });
  const journalPath = join(folder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as Journal;
  journal.entries = journal.entries.filter(({ tag }) => tag !== "0006_kalender_payloads");
  writeFileSync(journalPath, JSON.stringify(journal));
  const database = createDatabase(":memory:");
  const client = database.$client;

  try {
    migrateDatabase(database, folder);
    client.run("insert into user (id, name, email) values ('u1', 'Max', 'max@example.com')");
    client.run("insert into tax_years (id, user_id, jahr, angaben) values ('y1', 'u1', 2025, '{}')");
    const insert = (id: string, kind: string, payload: object) =>
      client.run(
        "insert into entries (id, tax_year_id, kind, titel, payload, herkunft, via) values (?, 'y1', ?, 'T', ?, 'nutzer', 'web')",
        [id, kind, JSON.stringify(payload)],
      );
    insert("w", "n.wege", { staette_id: "s1", von: "2025-01-01", bis: "2025-12-31", tage: 200, km: 5 });
    insert("h", "n.homeoffice", { tage: 40, kein_anderer_arbeitsplatz: true });
    insert("r", "n.reise", { tage: 2 });

    migrateDatabase(database);
    const payload = (id: string) => database.get<[string]>(sql`select payload from entries where id = ${id}`)?.[0];
    expect(JSON.parse(payload("w") ?? "")).toEqual({ staette_id: "s1", km: 5 });
    expect(JSON.parse(payload("h") ?? "")).toEqual({ kein_anderer_arbeitsplatz: true });
    expect(JSON.parse(payload("r") ?? "")).toEqual({ tage: 2 });
  } finally {
    client.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test("keeps child rows when a migration recreates a parent table", () => {
  const database = createDatabase(":memory:");
  const folder = migrationsWith(`PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE \`__new_user\` (
	\`id\` text PRIMARY KEY NOT NULL,
	\`name\` text NOT NULL,
	\`email\` text NOT NULL,
	\`email_verified\` integer DEFAULT false NOT NULL,
	\`image\` text,
	\`created_at\` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	\`updated_at\` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
INSERT INTO \`__new_user\` SELECT * FROM \`user\`;--> statement-breakpoint
DROP TABLE \`user\`;--> statement-breakpoint
ALTER TABLE \`__new_user\` RENAME TO \`user\`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX \`user_email_unique\` ON \`user\` (\`email\`);`);

  try {
    migrateDatabase(database);
    database.$client.run("insert into user (id, name, email) values ('u1', 'Max', 'max@example.com')");
    database.$client.run("insert into tax_years (id, user_id, jahr, angaben) values ('y1', 'u1', 2024, '{}')");

    migrateDatabase(database, folder);

    expect(database.get(sql`select count(*) from tax_years`)).toEqual([1]);
    expect(database.get(sql`PRAGMA foreign_keys`)).toEqual([1]);
  } finally {
    database.$client.close();
    rmSync(folder, { recursive: true });
  }
});

test("rejects migrations that leave foreign key violations", () => {
  const database = createDatabase(":memory:");
  const folder = migrationsWith("DELETE FROM `user`;");

  try {
    migrateDatabase(database);
    database.$client.run("insert into user (id, name, email) values ('u1', 'Max', 'max@example.com')");
    database.$client.run("insert into tax_years (id, user_id, jahr, angaben) values ('y1', 'u1', 2024, '{}')");

    expect(() => migrateDatabase(database, folder)).toThrow("foreign key violations");
    expect(database.get(sql`PRAGMA foreign_keys`)).toEqual([1]);
  } finally {
    database.$client.close();
    rmSync(folder, { recursive: true });
  }
});
