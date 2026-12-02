import { beforeAll, describe, expect, test } from "bun:test";
import { migrateDatabase } from "@tax-tracker/shared/db";
import { user } from "@tax-tracker/shared/db/schema";
import { createAuthEndpoint } from "better-auth/api";
import { auth } from "./auth";
import { database } from "./db";

beforeAll(() => migrateDatabase(database));

describe("email allowlist", () => {
  test("rejects users whose email is not verified", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "alice@tax-tracker.local", name: "Alice", emailVerified: false },
      { method: "oauth" },
    );

    expect(created).toBeNull();
    expect(await internalAdapter.findUserByEmail("alice@tax-tracker.local")).toBeNull();
  });

  test("creates users whose verified email is allowed, ignoring case", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "Alice@Tax-Tracker.local", name: "Alice", emailVerified: true },
      { method: "oauth" },
    );

    expect(created?.email).toBe("alice@tax-tracker.local");
  });

  test("rejects users whose email is not allowed", async () => {
    const { internalAdapter } = await auth.$context;

    const created = await internalAdapter.createUser(
      { email: "mallory@tax-tracker.local", name: "Mallory", emailVerified: true },
      { method: "oauth" },
    );

    expect(created).toBeNull();
    expect(await internalAdapter.findUserByEmail("mallory@tax-tracker.local")).toBeNull();
  });

  test("rejects sessions for existing users that are no longer allowed", async () => {
    const { internalAdapter } = await auth.$context;
    database
      .insert(user)
      .values({ id: "removed", name: "Removed", email: "removed@tax-tracker.local", emailVerified: true })
      .run();

    const session = await internalAdapter.createSession("removed");

    expect(session).toBeNull();
  });

  test("rejects sessions for existing users with unverified email", async () => {
    const { internalAdapter } = await auth.$context;
    const alice = await internalAdapter.findUserByEmail("alice@tax-tracker.local");
    if (!alice) throw new Error("Missing allowed test user");

    await internalAdapter.updateUser(alice.user.id, { emailVerified: false });
    try {
      const session = await internalAdapter.createSession(alice.user.id);
      expect(session).toBeNull();
    } finally {
      await internalAdapter.updateUser(alice.user.id, { emailVerified: true });
    }
  });
});

test("stores a session without the client IP address", async () => {
  const context = await auth.$context;
  const member = await context.internalAdapter.createUser(
    { email: "mcp@tax-tracker.local", name: "Session test", emailVerified: true },
    { method: "oauth" },
  );
  if (!member) throw new Error("Missing allowed test user");

  try {
    const createSession = createAuthEndpoint({ method: "POST" }, (ctx) =>
      ctx.context.internalAdapter.createSession(member.id),
    );
    const session = await createSession({
      context,
      headers: new Headers({ "x-forwarded-for": "192.0.2.1", "user-agent": "Auth test" }),
    });
    if (!session) throw new Error("Missing session");

    const stored = await database.query.session.findFirst({
      columns: { ipAddress: true, userAgent: true },
      where: (row, { eq }) => eq(row.id, session.id),
    });
    expect(stored).toEqual({ ipAddress: null, userAgent: "Auth test" });
  } finally {
    await context.internalAdapter.deleteUser(member.id);
  }
});
