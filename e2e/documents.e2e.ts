import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("lädt einen Beleg hoch, verknüpft ihn und lädt ihn byte-identisch herunter", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await page.goto("/app/belege?jahr=2023");

  const filename = "Beleg für das Testarchiv.pdf";
  const title = "Beleg für das Testarchiv";
  const pdf = Buffer.from(`%PDF-1.7\n${crypto.randomUUID()}\n%%EOF`);
  const archive = page.getByRole("region", { name: "Belegdateien" });
  async function upload() {
    await archive.getByLabel("Datei", { exact: true }).setInputFiles({
      name: filename,
      mimeType: "application/pdf",
      buffer: pdf,
    });
    await archive.getByLabel("Datenklasse").selectOption("B");
    await archive.getByRole("button", { name: "Datei hochladen" }).click();
  }

  await upload();
  await expect(archive.getByText("Datei hochgeladen.", { exact: false })).toBeVisible();
  const remove = archive.getByRole("button", { name: `${filename} löschen` });
  await expect(remove).toBeEnabled();

  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Titel", { exact: true }).fill(title);
  await editor.getByLabel("Belegdatei").selectOption({ label: filename });
  await editor.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(editor).toBeHidden();
  await expect(remove).toBeDisabled();

  const row = page.getByRole("row").filter({ hasText: title });
  const downloadEvent = page.waitForEvent("download");
  await row.getByRole("link", { name: `${filename} herunterladen` }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await readFile(await download.path())).toEqual(pdf);

  await upload();
  const duplicate = archive.getByRole("status");
  await expect(duplicate).toContainText("Diese Datei ist bereits");
  await expect(duplicate.getByRole("link", { name: `${title} · 2023` })).toBeVisible();
  await expect(remove).toHaveCount(1);

  await row.getByRole("button", { name: `${title} bearbeiten` }).click();
  await expect(editor.getByLabel("Belegdatei").locator("option:checked")).toHaveText(filename);
  await editor.getByLabel("Belegdatei").selectOption("");
  await editor.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(remove).toBeEnabled();

  page.once("dialog", (dialog) => dialog.accept());
  await remove.click();
  await expect(remove).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: `${title} löschen` }).click();
  await expect(row).toHaveCount(0);
});
