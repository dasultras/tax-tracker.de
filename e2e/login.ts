import { expect, type Page } from "@playwright/test";

export async function login(page: Page, user: RegExp = /^Alice/): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: user }).click();
  await expect(page).toHaveURL("/app");
}
