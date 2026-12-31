import { expect, type Page } from "@playwright/test";

export async function saveYear(page: Page, changes?: string[]) {
  await page.getByRole("button", { name: "Änderungen prüfen" }).click();
  const review = page.getByRole("alertdialog", { name: /^Änderungen/ });
  if (changes) await expect(review.getByRole("listitem")).toHaveText(changes);
  await review.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();
}
