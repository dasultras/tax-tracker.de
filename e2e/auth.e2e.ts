import { expect, test, type Page } from "@playwright/test";

async function signInAs(page: Page, account: "Alice" | "Mallory") {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: new RegExp(`^${account}`) }).click();
}

test("locks the app and the API for visitors without a session", async ({ page, request }) => {
  await page.goto("/app");

  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  expect((await request.get("/api/v1/me")).status()).toBe(401);
});

test("signs in an allowed account and signs out again", async ({ page }) => {
  await signInAs(page, "Alice");

  await expect(page).toHaveURL("/app");
  await expect(page.getByText("Alice Example")).toBeVisible();

  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/app");
  await expect(page).toHaveURL("/login");
});

test("rejects an account whose email is not allowed", async ({ page }) => {
  await signInAs(page, "Mallory");

  await expect(page).toHaveURL(/\/login\?error=/);
  await expect(page.getByRole("alert").filter({ hasText: "nicht freigegeben" })).toBeVisible();
  await page.goto("/app");
  await expect(page).toHaveURL("/login");
});

for (const [target, expected] of [
  ["/app?source=login", "/app?source=login"],
  ["https://untrusted.example", "/app"],
  ["//untrusted.example", "/app"],
  ["/\\untrusted.example", "/app"],
] as const) {
  test(`sign-in validates callback URL ${target}`, async ({ page }) => {
    await page.route("**/api/auth/sign-in/social", (route) => route.abort());
    await page.goto(`/login?${new URLSearchParams({ callbackURL: target })}`);
    const [request] = await Promise.all([
      page.waitForRequest((outgoing) => outgoing.url().endsWith("/api/auth/sign-in/social")),
      page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click(),
    ]);
    expect(request.postDataJSON().callbackURL).toBe(expected);
  });
}
