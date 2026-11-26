import { expect, test } from "@playwright/test";

test("erfasst Lohnsteuerbescheinigung, Arbeitswege und Arbeitsmittel", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await page.goto("/app/belege");

  const entry = page.getByRole("dialog");
  const openEditor = () => page.getByRole("button", { name: "Eintrag erfassen" }).click();
  async function saveEntry(title: string) {
    await entry.getByRole("button", { name: "Eintrag speichern" }).click();
    await expect(entry).toBeHidden();
    await expect(page.getByRole("row").filter({ hasText: title })).toBeVisible();
  }

  await openEditor();
  await entry.getByLabel("Eintragsart").selectOption("lstb");
  await entry.getByLabel("Titel", { exact: true }).fill("Jahresbescheinigung Example");
  await entry.getByLabel("Arbeitgeber", { exact: true }).fill("Example GmbH");
  await entry.getByLabel("Steuerklasse").selectOption("1");
  await entry.getByLabel("Bruttoarbeitslohn (€)", { exact: true }).fill("48.600,75");
  await entry.getByLabel("Einbehaltene Lohnsteuer").fill("7.214,00");
  const fillZero = (label: string) => entry.getByLabel(`${label} (€)`, { exact: true }).fill("0,00");
  await fillZero("Solidaritätszuschlag");
  await fillZero("Kirchensteuer");
  await fillZero("Rentenversicherung (Arbeitnehmeranteil)");
  await fillZero("Rentenversicherung (Arbeitgeberanteil)");
  await fillZero("Krankenversicherung (Arbeitnehmeranteil)");
  await fillZero("Pflegeversicherung (Arbeitnehmeranteil)");
  await fillZero("Arbeitslosenversicherung (Arbeitnehmeranteil)");
  await saveEntry("Jahresbescheinigung Example");

  await openEditor();
  await entry.getByLabel("Eintragsart").selectOption("n.wege");
  await entry.getByLabel("Titel", { exact: true }).fill("Pendeln zum Büro");
  await expect(entry.getByLabel("Tätigkeitsstätte (ID oder Bezeichnung)")).toHaveValue("hauptstaette");
  await entry.getByLabel("Zeitraum von").fill("2025-01-01");
  await entry.getByLabel("Zeitraum bis").fill("2025-12-31");
  await entry.getByLabel("Arbeitstage vor Ort").fill("80");
  await entry.getByLabel("Einfache Entfernung (km)").fill("25");
  await entry.getByLabel("Davon mit dem Pkw (km)").fill("24");
  await entry.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(entry.getByText("Die Teilstrecken müssen zusammen die einfache Entfernung ergeben.")).toBeVisible();
  await entry.getByLabel("Davon mit dem Pkw (km)").fill("25");
  await saveEntry("Pendeln zum Büro");

  await openEditor();
  await entry.getByLabel("Eintragsart").selectOption("n.arbeitsmittel");
  await entry.getByLabel("Titel", { exact: true }).fill("Monitor fürs Büro");
  await entry.getByLabel("Kaufdatum").fill("2025-04-02");
  await entry.getByLabel("Kaufpreis (brutto)").fill("249,50");
  await entry.getByLabel("Umsatzsteuersatz").selectOption("19");
  await entry.getByLabel("Computer, Zubehör oder Software").check();
  await saveEntry("Monitor fürs Büro");

  await page.goto("/app");
  await expect(page.getByText("3 erfasste Einträge")).toBeVisible();
  await expect(page.getByText("2 Positionen · Vorschau")).toBeVisible();
  await expect(page.getByText("48.600,75 €")).toBeVisible();
  await expect(page.getByText("881,50 €")).toBeVisible();
  await expect(page.getByText("1.230,00 €")).toBeVisible();
  await page.getByLabel("Beruf", { exact: true }).fill("Entwicklerin");
  await page.getByRole("button", { name: "Jahresangaben speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Beruf", { exact: true })).toHaveValue("Entwicklerin");
  await page.getByRole("link", { name: "Belege ansehen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Jahresbescheinigung Example" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Pendeln zum Büro" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Monitor fürs Büro" })).toBeVisible();

  await page.getByRole("button", { name: "Monitor fürs Büro bearbeiten" }).click();
  await expect(entry.getByLabel("Kaufpreis (brutto)")).toHaveValue("249,50");
  await entry.getByLabel("Titel", { exact: true }).fill("Arbeitsmonitor");
  await saveEntry("Arbeitsmonitor");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Arbeitsmonitor löschen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Arbeitsmonitor" })).toHaveCount(0);

  await page.getByRole("link", { name: "2024", exact: true }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2024");
  await expect(page.getByText("Für dieses Steuerjahr sind noch keine Belege erfasst.")).toBeVisible();
});
