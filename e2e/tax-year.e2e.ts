import { expect, test, type Page } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
}

test("merkt sich das Steuerjahr aus der Kopfzeile über alle Bereiche und Reloads", async ({ page }) => {
  await login(page);
  const taxYear = page.getByRole("combobox", { name: "Steuerjahr" });
  const tabs = page.getByRole("navigation", { name: "Bereiche" });
  await expect(taxYear).toHaveText(/2025/);

  await taxYear.click();
  await page.getByRole("option", { name: "2024" }).click();
  await expect(page.getByRole("heading", { name: "Steuerjahr 2024" })).toBeVisible();
  await expect(page).toHaveURL("/app");
  await capturePrMedia(page, "kopfzeile-desktop");
  const pill = await tabs.getByRole("list").boundingBox();
  const yearBox = await taxYear.boundingBox();
  expect(yearBox!.x + yearBox!.width).toBeLessThanOrEqual(pill!.x + pill!.width);

  await tabs.getByRole("link", { name: "Belege" }).click();
  await expect(page.getByText(/^\d+ (Eintrag|Einträge) für 2024\b/)).toBeVisible();
  await tabs.getByRole("link", { name: "Erklärung" }).click();
  await expect(page.getByRole("heading", { name: "Erklärung 2024" })).toBeVisible();
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Profil" }).click();
  await expect(page).toHaveURL("/app/profil");
  await expect(taxYear).toHaveText(/2024/);
  await tabs.getByRole("link", { name: "Übersicht" }).click();
  await expect(page.getByRole("heading", { name: "Steuerjahr 2024" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Steuerjahr 2024" })).toBeVisible();
  await expect(taxYear).toHaveText(/2024/);
});

test("übernimmt ?jahr= als Deep-Link und behält den Belege-Filter beim Wechsel", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 744 });
  await login(page);
  const taxYear = page.getByRole("combobox", { name: "Steuerjahr" });

  await page.goto("/app/belege?jahr=2023&filter=n");
  await expect(taxYear).toHaveText(/2023/);
  await capturePrMedia(page, "kopfzeile-mobil");
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate("window.scrollY")).toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: "Tax-Tracker, zur Homepage" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Konto von Alice Example" })).toBeInViewport();
  await taxYear.click();
  await page.getByRole("option", { name: "2022" }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2022&filter=n");
  await expect(page.getByText("für 2022")).toBeVisible();

  await page.getByRole("navigation", { name: "Bereiche" }).getByRole("link", { name: "Erklärung" }).click();
  await expect(page.getByRole("heading", { name: "Erklärung 2022" })).toBeVisible();
});
