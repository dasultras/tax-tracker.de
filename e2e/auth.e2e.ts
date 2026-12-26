import { expect, test, type Page } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

async function signInAs(page: Page, account: "Alice" | "Mallory" | "Robin" | "Kim") {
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

  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Chat verbinden" }).click();
  await expect(page.getByRole("heading", { name: "MCP-Adresse eintragen" })).toBeVisible();
  await expect(page.getByText("Server erreichbar")).toHaveCount(0);
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/app");
  await expect(page).toHaveURL("/login");
});

test("bestätigt die ELSTER-Datenschutzhinweise vor der ersten ERiC-Nutzung", async ({ page }, { retry }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, retry === 0 ? "Robin" : "Kim");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/erklaerung?jahr=2025");
  await expect(page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" })).toBeDisabled();
  expect((await page.request.post("/api/v1/years/2025/validate")).status()).toBe(403);

  const notice = page.getByRole("region", { name: "ELSTER-Datenschutzhinweise" });
  await page.goto("/einrichtung");
  await expect(notice).toBeVisible();
  await page.goto("/bescheinigungen/2025");
  await expect(notice).toBeVisible();
  await page.goto("/app/profil");
  await expect(notice.getByRole("link", { name: "Informationsschreiben der Steuerverwaltung (PDF)" })).toBeVisible();
  await expect(notice).toContainText(/Beim Speichern.*Photon.*FOSSGIS Valhalla.*IP-Adresse.*Konto/);
  await expect(notice.getByRole("link", { name: "Datenschutzerklärung" })).toHaveAttribute("href", "/datenschutz");
  await expect(notice.getByText("Datenschutzhinweis der Finanzverwaltung")).toBeVisible();
  await expect(page.getByLabel("Vorname", { exact: true })).toHaveCount(0);
  await capturePrMedia(page, "elster-datenschutzhinweise");
  await notice.getByRole("button", { name: "Kenntnisnahme bestätigen" }).click();
  await expect(page.getByLabel("Vorname", { exact: true })).toBeVisible();
  await page.reload();
  await expect(notice).toHaveCount(0);
  expect((await page.request.get("/api/v1/profile/finanzaemter")).ok()).toBe(true);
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
