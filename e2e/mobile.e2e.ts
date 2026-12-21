import { expect, test } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

for (const path of [
  "/",
  "/app/chat",
  "/app",
  "/app/kalender",
  "/app/belege",
  "/app/erklaerung",
  "/app/profil",
  "/app/zertifikate",
]) {
  test(`${path} passt ohne horizontales Scrollen in den Bildschirm`, async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
    await page.getByRole("button", { name: /^Alice/ }).click();
    await expect(page).toHaveURL("/app");
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    async function checkWidth(width: number) {
      await page.setViewportSize({ width, height: 744 });
      expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(width);
      if (path === "/app" && width === 320) await capturePrMedia(page, "uebersicht-320");
      if (path === "/app/belege") await capturePrMedia(page, `belege-${width}`);
    }

    await checkWidth(320);
    await checkWidth(375);
    await checkWidth(768);
  });
}
