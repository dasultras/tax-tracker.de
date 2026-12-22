import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { capturePrMedia } from "./pr-media";

test("lädt einen Beleg hoch, ordnet ihn im Inspector zu und lädt ihn byte-identisch herunter", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await page.goto("/app/belege?jahr=2023");

  const filename = "Beleg für das Testarchiv.pdf";
  const title = "Beleg für das Testarchiv";
  const pdf = Buffer.from(`%PDF-1.7\n${crypto.randomUUID()}\n%%EOF`);
  const dropzone = page.getByRole("region", { name: "Belegdatei ablegen oder auswählen" });
  async function upload() {
    await dropzone.getByLabel("Datenklasse").selectOption("B");
    const chooser = page.waitForEvent("filechooser");
    await dropzone.getByRole("button", { name: "Datei auswählen" }).click();
    await (await chooser).setFiles({ name: filename, mimeType: "application/pdf", buffer: pdf });
  }

  await upload();
  const status = page.getByRole("status").filter({ hasText: filename });
  await expect(status).toContainText("hochgeladen.");
  const looseRow = page.getByRole("row").filter({ hasText: filename });
  await expect(looseRow).toContainText("Noch ohne Eintrag");
  await expect(looseRow).toContainText("Vertraulich (B)");
  await page.getByRole("link", { name: /^Ohne Eintrag \(\d+\)$/ }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2023&filter=ohne-eintrag");
  await expect(looseRow).toBeVisible();

  await status.getByRole("button", { name: "Ansehen & zuordnen →" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByRole("heading", { name: filename })).toBeVisible();
  await expect(editor.getByTitle(`Vorschau von ${filename}`)).toHaveAttribute("src", /\/content\?inline=1$/);
  await expect(editor.getByRole("combobox", { name: /Belegdatei/ })).toHaveCount(0);
  await expect(editor.getByLabel("Herkunft")).toHaveValue("beleg");
  await editor.getByLabel("Titel", { exact: true }).fill(title);
  await editor.getByRole("tab", { name: "Bestehendem Eintrag zuordnen" }).click();
  await expect(editor.getByRole("checkbox", { name: "Nur ohne Belegdatei" })).toBeChecked();
  await capturePrMedia(page, "inspector-zuordnen");
  await editor.getByRole("tab", { name: "Neuen Eintrag anlegen" }).click();
  await expect(editor.getByLabel("Titel", { exact: true })).toHaveValue(title);
  await capturePrMedia(page, "inspector-neuer-eintrag");
  await editor.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(editor).toBeHidden();
  await expect(page).toHaveURL("/app/belege?jahr=2023&filter=ohne-eintrag");
  await expect(looseRow).toHaveCount(0);

  await page.goto("/app/belege?jahr=2023");
  const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: `${title} bearbeiten` }) });
  await expect(row).toContainText(filename);
  await capturePrMedia(page, "belegliste-vereint");
  await row.getByRole("button", { name: `${title} bearbeiten` }).click();
  await expect(editor.getByTitle(`Vorschau von ${filename}`)).toBeVisible();
  await capturePrMedia(page, "inspector-eintrag");
  const downloadEvent = page.waitForEvent("download");
  await editor.getByRole("link", { name: `${filename} herunterladen` }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await readFile(await download.path())).toEqual(pdf);
  await editor.getByRole("button", { name: "Schließen" }).click();

  await upload();
  const duplicate = page.getByRole("status").filter({ hasText: "Diese Datei ist bereits" });
  await expect(duplicate.getByRole("link", { name: `${title} · 2023` })).toBeVisible();

  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const reuse = editor.getByRole("button", { name: `${filename} zuordnen` });
  await expect(reuse).toBeHidden();
  await editor.getByText("Bereits verknüpfte Belege").click();
  await expect(reuse).toBeVisible();
  await capturePrMedia(page, "inspector-beleg-wiederverwenden");
  await reuse.click();
  await editor.getByLabel("Titel", { exact: true }).fill("Zweiter Eintrag");
  await editor.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(editor).toBeHidden();
  await expect(looseRow).toHaveCount(2);
  await expect(row).toContainText(filename);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Zweiter Eintrag löschen" }).click();
  await expect(looseRow).toHaveCount(1);

  await row.getByRole("button", { name: `${title} bearbeiten` }).click();
  await editor.getByRole("button", { name: "Trennen" }).click();
  await expect(editor.getByRole("heading", { name: "Belegdatei fehlt" })).toBeVisible();
  await expect(editor.getByRole("button", { name: "Nächster Beleg (Alt+↓)" })).toBeDisabled();
  await editor.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(editor).toBeHidden();
  await expect(row).toContainText("Belegdatei fehlt");
  await page.getByRole("link", { name: /^Belegdatei fehlt \(\d+\)$/ }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2023&filter=belegdatei-fehlt");
  await expect(row).toBeVisible();
  await expect(looseRow).toHaveCount(0);
  await page.getByRole("link", { name: /^Belegdatei fehlt \(\d+\)$/ }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2023");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `${filename} löschen` }).click();
  await expect(looseRow).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: `${title} löschen` }).click();
  await expect(row).toHaveCount(0);
});
