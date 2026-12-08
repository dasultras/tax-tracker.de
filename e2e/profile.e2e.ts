import { expect, test } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

test("speichert ein Steuerprofil, zeigt IBAN-Fehler und übernimmt Tätigkeitsstätten", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 744 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);
  const emptyDraft = { person: {}, adresse: {}, bank: { keine: false }, religion: [], staetten: [] };
  expect((await page.request.put("/api/v1/profile", { data: emptyDraft })).ok()).toBe(true);
  await page.getByRole("navigation", { name: "Bereiche" }).getByRole("link", { name: "Profil" }).click();
  await expect(page).toHaveURL("/app/profil");

  const land = page.getByRole("combobox", { name: "Bundesland / Landnummer" });
  const landOption = page.getByRole("option", { name: /Nordrhein-Westfalen \(51\)/ });
  const office = page.getByRole("combobox", { name: "Finanzamt", exact: true });
  const religion = page.getByRole("combobox", { name: "Religion", exact: true });
  const taxNumber = page.getByLabel(/^13-stellige ELSTER-Steuernummer/);
  const iban = page.getByLabel(/^IBAN/);
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  const discardAll = page.getByRole("button", { name: "Alle verwerfen" });
  const firstName = page.getByLabel("Vorname", { exact: true });
  const lastName = page.getByLabel("Nachname", { exact: true });
  const birthday = page.getByLabel("Geburtsdatum", { exact: true });

  await page.route("**/api/v1/profile/finanzaemter?land=51", (route) => route.abort(), { times: 1 });
  await land.click();
  await landOption.click();
  await expect(page.getByLabel("Finanzamtsnummer", { exact: true })).toBeEditable();
  await page.reload();
  await expect(save).toHaveCount(0);

  await firstName.fill("Erika");
  await lastName.fill("Muster");
  await birthday.fill("31.02.1990");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Gib ein gültiges Datum als TT.MM.JJJJ ein." })).toBeVisible();
  await birthday.fill("12041990");
  await expect(birthday).toHaveValue("12.04.1990");
  await save.click();
  await expect(
    page.getByText("Profil gespeichert. Für ELSTER fehlen noch: Anschrift, Finanzamt, Bankverbindung.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(save).toHaveCount(0);
  await page.reload();
  await expect(firstName).toHaveValue("Erika");
  await expect(birthday).toHaveValue("12.04.1990");

  await firstName.fill("Erik");
  await lastName.fill("Beispiel");
  const undoFirstName = page.getByRole("button", { name: "Änderung an „Vorname“ verwerfen" });
  await expect(undoFirstName).toBeVisible();
  await expect(save).toBeVisible();
  await capturePrMedia(page, "profil-ungespeicherte-aenderungen");
  await undoFirstName.click();
  await expect(firstName).toHaveValue("Erika");
  await expect(firstName).toBeFocused();
  await expect(undoFirstName).toHaveCount(0);
  await expect(save).toBeVisible();
  await discardAll.click();
  await expect(lastName).toHaveValue("Muster");
  await expect(save).toHaveCount(0);

  const fields = [
    ["Vorname", "Erika"],
    ["Nachname", "Muster"],
    [/^Titel/, "Dr."],
    ["Geburtsdatum", "12.04.1990"],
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
  await page.getByLabel("Gültig ab").fill("01.01.2022");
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

  await expect(save).toHaveCount(0);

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
  await expect(page.getByLabel("Gültig ab")).toHaveValue("01.01.2022");
  await expect(religion).toContainText("Keine (nicht kirchensteuerpflichtig)");
  await page.getByLabel(/^Telefon/).fill("02064 654321");
  await expect(save).toBeVisible();
  await capturePrMedia(page, "profil-desktop-pill");
  await discardAll.click();
  await expect(page.getByLabel(/^Telefon/)).toHaveValue("02064 123456");

  await page.getByRole("link", { name: "Belege", exact: true }).click();
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Eintragsart").selectOption("n.wege");
  const workplaceSelect = editor.getByLabel("Tätigkeitsstätte", { exact: true });
  await workplaceSelect.selectOption({ label: "Büro Dinslaken" });
  await expect(workplaceSelect).toHaveValue(/^[a-f0-9-]{36}$/);
});
