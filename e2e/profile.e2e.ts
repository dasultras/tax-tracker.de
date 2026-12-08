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

  const addressSearch = page.getByRole("combobox", { name: "Adresse suchen" });
  const addressPreview = page.getByLabel("Anschrift im Profil");
  const street = page.getByLabel("Straße", { exact: true });
  const office = page.getByRole("combobox", { name: "Finanzamt", exact: true });
  const religion = page.getByRole("combobox", { name: "Religion", exact: true });
  const taxNumber = page.getByLabel(/^13-stellige ELSTER-Steuernummer/);
  const iban = page.getByLabel(/^IBAN/);
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  const discardAll = page.getByRole("button", { name: "Alle verwerfen" });
  const firstName = page.getByLabel("Vorname", { exact: true });
  const lastName = page.getByLabel("Nachname", { exact: true });
  const birthday = page.getByLabel("Geburtsdatum", { exact: true });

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

  await expect(street).toHaveCount(0);
  await addressSearch.fill("Ausfall 1");
  await expect(
    page.getByRole("status").filter({ hasText: "Die Adresssuche ist gerade nicht verfügbar." }),
  ).toBeAttached();
  await expect(street).toBeEditable();
  await page.reload();
  await expect(street).toHaveCount(0);

  await addressSearch.fill("Hauptstraße 12a Dinsl");
  await expect(page.getByRole("option", { name: /^Hauptstraße 12a/ })).toBeVisible();
  await capturePrMedia(page, "profil-adresssuche");
  await addressSearch.fill("Hauptstraße 1 Dinsl");
  await addressSearch.press("Enter");
  await expect(addressPreview).toHaveCount(0);
  await expect(page.getByRole("option", { name: /^Hauptstraße 12a/ })).toBeVisible();
  await addressSearch.press("Enter");
  await expect(addressSearch).toHaveValue("");
  await expect(addressPreview).toContainText("Hauptstraße 12a");
  await expect(addressPreview).toContainText("46535 Dinslaken");
  await expect(street).toHaveCount(0);
  await expect(save).toBeVisible();
  await page.getByRole("button", { name: "Adresse einzeln bearbeiten" }).click();
  await expect(street).toBeFocused();
  const address = [
    ["Straße", "Hauptstraße"],
    ["Hausnummer", "12"],
    [/^Hausnummernzusatz/, "a"],
    [/^Postleitzahl \(Deutschland\)/, "46535"],
    ["Ort", "Dinslaken"],
  ] as const;
  await Promise.all(
    address.map(([label, value]) => expect(page.getByLabel(label, { exact: true })).toHaveValue(value)),
  );
  await page.getByLabel(/^Adresszusatz/).fill("Hinterhaus");
  await capturePrMedia(page, "profil-adresse-einzelfelder");

  const fields = [
    ["Vorname", "Erika"],
    ["Nachname", "Muster"],
    [/^Titel/, "Dr."],
    ["Geburtsdatum", "12.04.1990"],
    [/^Telefon/, "02064 123456"],
  ] as const;
  await fields.reduce(
    (filled, [label, value]) => filled.then(() => page.getByLabel(label, { exact: true }).fill(value)),
    Promise.resolve(),
  );

  const bescheid = page.getByLabel("Steuernummer aus dem Bescheid");
  await expect(bescheid).toHaveAttribute("placeholder", "z. B. 123/456/78901");
  await office.fill("5201");
  await expect(page.getByRole("option")).toHaveText([/^Finanzamt der Vorschau-Fixture/]);
  await office.fill("dinsl");
  await expect(page.getByRole("option", { name: /^Finanzamt Dinslaken/ })).toContainText(
    "5101 · Nordrhein-Westfalen (51)",
  );
  await capturePrMedia(page, "profil-finanzamt-suche");
  await page.getByRole("option", { name: /^Finanzamt Dinslaken/ }).click();
  await expect(office).toHaveValue("Finanzamt Dinslaken");
  await expect(page.getByText("Finanzamtsnummer 5101 · Nordrhein-Westfalen (51)")).toBeVisible();
  await expect(bescheid).toHaveAttribute("placeholder", "z. B. 123/4567/8901");
  await capturePrMedia(page, "profil-steuernummer-beispiel");
  await bescheid.fill("101/1234/5678");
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
  await expect(addressPreview).toContainText("Hauptstraße 12a");
  await expect(addressPreview).toContainText("Hinterhaus");
  await expect(addressPreview).toContainText("46535 Dinslaken");
  await expect(office).toHaveValue("Finanzamt Dinslaken");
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
