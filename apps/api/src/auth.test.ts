import { beforeAll, describe, expect, test } from "bun:test";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { user } from "@tax-tracker/shared/db/schema";
import { auth } from "./auth";
import { database } from "./db";

beforeAll(() => migrateDatabase(database));

describe("email allowlist", () => {
  test("creates users whose email is allowed, ignoring case", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "Alice@Tax-Tracker.local", name: "Alice" },
      { method: "oauth" },
    );

    expect(created?.email).toBe("alice@tax-tracker.local");
  });

  test("rejects users whose email is not allowed", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "mallory@tax-tracker.local", name: "Mallory" },
      { method: "oauth" },
    );

    expect(created).toBeNull();
    expect(await internalAdapter.findUserByEmail("mallory@tax-tracker.local")).toBeNull();
  });

  test("rejects sessions for existing users that are no longer allowed", async () => {
    const { internalAdapter } = await auth.$context;
    database.insert(user).values({ id: "removed", name: "Removed", email: "removed@tax-tracker.local" }).run();

    const session = await internalAdapter.createSession("removed");

    expect(session).toBeNull();
  });
});
