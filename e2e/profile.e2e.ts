import { expect, test } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";

test("speichert ein Steuerprofil, zeigt IBAN-Fehler und übernimmt Tätigkeitsstätten", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 744 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);
  await page.getByRole("navigation", { name: "Bereiche" }).getByRole("link", { name: "Profil" }).click();
  await expect(page).toHaveURL("/app/profil");

  const land = page.getByRole("combobox", { name: "Bundesland / Landnummer" });
  const landOption = page.getByRole("option", { name: /Nordrhein-Westfalen \(51\)/ });
  const office = page.getByRole("combobox", { name: "Finanzamt", exact: true });
  const religion = page.getByRole("combobox", { name: "Religion", exact: true });
  const taxNumber = page.getByLabel(/^13-stellige ELSTER-Steuernummer/);
  const iban = page.getByLabel(/^IBAN/);
  const save = page.getByRole("button", { name: "Profil speichern" });

  await page.route("**/api/v1/profile/finanzaemter?land=51", (route) => route.abort(), { times: 1 });
  await land.click();
  await landOption.click();
  await expect(page.getByLabel("Finanzamtsnummer", { exact: true })).toBeEditable();
  await page.reload();

  const fields = [
    ["Vorname", "Erika"],
    ["Nachname", "Muster"],
    [/^Titel/, "Dr."],
    ["Geburtsdatum", "1990-04-12"],
    [/^Telefon/, "02064 123456"],
    ["Straße", "Hauptstraße"],
    ["Hausnummer", "12"],
    [/^Hausnummernzusatz/, "a"],
    [/^Adresszusatz/, "Hinterhaus"],
    [/^Postleitzahl \(Deutschland\)/, "46535"],
    ["Ort", "Dinslaken"],
  ] as const;
  await fields.reduce(
    (filled, [label, value]) => filled.then(() => page.getByLabel(label, { exact: true }).fill(value)),
    Promise.resolve(),
  );

  await land.click();
  await landOption.click();
  await office.click();
  await page.getByRole("option", { name: "Finanzamt Dinslaken" }).click();
  await page.getByLabel("Steuernummer aus dem Bescheid").fill("101/1234/5678");
  const convert = page.getByRole("button", { name: "Aus Bescheid umrechnen" });
  await convert.click();
  await expect(taxNumber).toHaveValue("5101012345678");

  const noTaxNumber = page.getByRole("button", { name: "Ich habe noch keine Steuernummer" });
  const dialog = page.getByRole("alertdialog");
  await noTaxNumber.click();
  await expect(dialog.getByText(/Neuaufnahme/)).toBeVisible();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(taxNumber).toHaveValue("5101012345678");
  await noTaxNumber.click();
  await dialog.getByRole("button", { name: "Ohne Steuernummer fortfahren" }).click();
  await expect(taxNumber).toHaveValue("");
  await convert.click();
  await expect(taxNumber).toHaveValue("5101012345678");

  await page.getByLabel(/^BIC/).fill("cobadeffxxx");
  await page.getByLabel(/^Kontoinhaber/).fill("Erika Muster");
  await page.getByRole("button", { name: "Religionszugehörigkeit hinzufügen" }).click();
  await page.getByLabel("Gültig ab").fill("2022-01-01");
  await religion.click();
  await page.getByRole("option", { name: "Keine (nicht kirchensteuerpflichtig)", exact: true }).click();

  await page.getByRole("button", { name: "Tätigkeitsstätte hinzufügen" }).click();
  const workplace = [
    ["Bezeichnung", "Büro Dinslaken"],
    ["Straße der Tätigkeitsstätte", "Werkstraße 1"],
    ["Postleitzahl der Tätigkeitsstätte", "46535"],
    ["Ort der Tätigkeitsstätte", "Dinslaken"],
  ] as const;
  await workplace.reduce(
    (filled, [label, value]) => filled.then(() => page.getByLabel(label, { exact: true }).fill(value)),
    Promise.resolve(),
  );
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBe(320);

  await iban.fill("DE89 3704 0044 0532 0130 01");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Diese IBAN ist ungültig." })).toBeVisible();
  await expect(iban).toHaveAttribute("aria-invalid", "true");
  await iban.fill("DE89 3704 0044 0532 0130 00");
  await save.click();
  await expect(page.getByText("Profil gespeichert.", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await Promise.all(
    [...fields, ...workplace].map(([label, value]) =>
      expect(page.getByLabel(label, { exact: true })).toHaveValue(value),
    ),
  );
  await expect(land).toContainText("Nordrhein-Westfalen (51)");
  await expect(office).toContainText("Finanzamt Dinslaken");
  await expect(taxNumber).toHaveValue("5101012345678");
  await expect(iban).toHaveValue("DE89370400440532013000");
  await expect(page.getByLabel(/^BIC/)).toHaveValue("COBADEFFXXX");
  await expect(page.getByLabel(/^Kontoinhaber/)).toHaveValue("Erika Muster");
  await expect(page.getByLabel("Gültig ab")).toHaveValue("2022-01-01");
  await expect(religion).toContainText("Keine (nicht kirchensteuerpflichtig)");

  await page.getByRole("link", { name: "Belege", exact: true }).click();
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Eintragsart").selectOption("n.wege");
  const workplaceSelect = editor.getByLabel("Tätigkeitsstätte", { exact: true });
  await workplaceSelect.selectOption({ label: "Büro Dinslaken" });
  await expect(workplaceSelect).toHaveValue(/^[a-f0-9-]{36}$/);
});
