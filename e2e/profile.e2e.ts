import { expect, type Page, test } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);
}

test("speichert ein Steuerprofil, zeigt IBAN-Fehler und übernimmt Tätigkeitsstätten", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 744 });
  await signIn(page);
  const emptyDraft = { person: {}, adressen: [{ id: "home" }], bank: { keine: false }, religion: [], staetten: [] };
  expect((await page.request.put("/api/v1/profile", { data: emptyDraft })).ok()).toBe(true);
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Profil" }).click();
  await expect(page).toHaveURL("/app/profil");

  const addressSearch = page.getByRole("combobox", { name: "Adresse", exact: true });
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

  await expect(page.getByLabel(/Gewohnt/)).toHaveCount(0);
  await expect(firstName).toBeVisible();
  await expect(addressSearch).toBeHidden();
  await expect(iban).toBeHidden();
  await firstName.fill("Erika");
  await lastName.fill("Muster");
  await birthday.fill("31.02.1990");
  await page.getByRole("button", { name: /^Persönliche Daten/ }).click();
  await expect(birthday).toBeHidden();
  await save.click();
  await expect(birthday).toBeFocused();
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
  await expect(addressSearch).toBeVisible();
  await expect(firstName).toBeHidden();
  await page.getByRole("button", { name: /^Persönliche Daten/ }).click();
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

  await expect(street).toBeHidden();
  await addressSearch.fill("Ausfall 1");
  await expect(
    page.getByRole("status").filter({ hasText: "Die Adresssuche ist gerade nicht verfügbar." }),
  ).toBeAttached();
  await expect(street).toBeEditable();
  await page.reload();
  await expect(street).toBeHidden();

  await addressSearch.fill("Hauptstraße 12a Dinsl");
  await expect(page.getByRole("option", { name: /^Hauptstraße 12a/ })).toBeVisible();
  await capturePrMedia(page, "profil-adresssuche");
  await addressSearch.fill("Hauptstraße 1 Dinsl");
  await addressSearch.press("Enter");
  await expect(addressSearch).toHaveValue("Hauptstraße 1 Dinsl");
  await expect(page.getByRole("option", { name: /^Hauptstraße 12a/ })).toBeVisible();
  await addressSearch.press("Enter");
  await expect(addressSearch).toHaveValue("Hauptstraße 12a, 46535 Dinslaken");
  await expect(street).toBeHidden();
  await expect(save).toBeVisible();
  await page.getByRole("button", { name: "Adresse: Einzeln bearbeiten" }).click();
  await expect(street).toBeFocused();
  const address = [
    ["Straße", "Hauptstraße"],
    ["Hausnummer", "12"],
    [/^Hausnummernzusatz/, "a"],
    ["Postleitzahl", "46535"],
    ["Ort", "Dinslaken"],
  ] as const;
  await Promise.all(
    address.map(([label, value]) => expect(page.getByLabel(label, { exact: true })).toHaveValue(value)),
  );
  await page.getByLabel(/^Adresszusatz/).fill("Hinterhaus");
  await expect(addressSearch).toHaveValue("Hauptstraße 12a, Hinterhaus, 46535 Dinslaken");
  await capturePrMedia(page, "profil-adresse-einzelfelder");
  await page.getByRole("button", { name: "Adresse: Felder schließen" }).click();
  await expect(street).toBeHidden();

  await page.getByRole("button", { name: /^Persönliche Daten/ }).click();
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

  const idHint = page.getByRole("button", { name: "Hinweis zu „Steuer-ID“" });
  await idHint.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Hinweis zu „Steuer-ID“" })).toContainText(
    "lebenslang gleich, steht auf der Lohnsteuerbescheinigung",
  );
  await capturePrMedia(page, "profil-info-hinweis");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(idHint).toBeFocused();

  await page.getByRole("button", { name: /^Finanzamt & Steuernummer/ }).click();
  const bescheid = page.getByLabel("Steuernummer aus dem Bescheid");
  await expect(bescheid).toHaveAttribute("placeholder", "z. B. 123/456/78901");
  await office.focus();
  await expect(page.getByRole("option")).toHaveText([/^Finanzamt Dinslaken/]);
  await expect(office).toHaveValue("");
  await capturePrMedia(page, "profil-finanzamt-vorschlag");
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
  await page.getByRole("button", { name: "Adresse: Einzeln bearbeiten" }).click();
  const domesticPostcode = page.getByLabel("Postleitzahl", { exact: true });
  const officeWarning = page.getByText(/Deine Postleitzahl und dein gewähltes Finanzamt/);
  await domesticPostcode.fill("80331");
  await expect(officeWarning).toBeVisible();
  await capturePrMedia(page, "profil-finanzamt-umzug");
  await domesticPostcode.fill("46535");
  await expect(officeWarning).toBeHidden();
  await page.getByRole("button", { name: "Adresse: Felder schließen" }).click();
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

  await page.getByRole("button", { name: /^Bankverbindung/ }).click();
  await expect(page.getByLabel(/^BIC/)).toBeHidden();
  await expect(page.getByLabel(/^Kontoinhaber/)).toBeHidden();
  await iban.fill("AT61 1904 3002 3457 3201");
  await page.getByLabel(/^BIC/).fill("cobadeffxxx");
  await page.getByLabel("Abweichender Kontoinhaber").check();
  await page.getByLabel(/^Kontoinhaber/).fill("Erika Muster");
  await page.getByRole("button", { name: /^Religionszugehörigkeit/ }).click();
  await page.getByRole("button", { name: "Religionszugehörigkeit hinzufügen" }).click();
  await page.getByLabel("Gültig ab").fill("01.01.2000");
  await religion.click();
  await page.getByRole("option", { name: "Römisch-katholisch", exact: true }).click();
  await page.getByRole("button", { name: "Kirchenaustritt erfassen" }).click();
  const churchExit = page.getByLabel("Ausgetreten am", { exact: true });
  await expect(churchExit).toBeFocused();
  await churchExit.fill("15.03.2023");
  await page.getByRole("button", { name: "Hinweis zu „Ausgetreten am“" }).click();
  await expect(page.getByRole("dialog", { name: "Hinweis zu „Ausgetreten am“" })).toContainText(
    "wirkt ab dem Folgemonat",
  );
  await capturePrMedia(page, "profil-kirchenaustritt");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Erste Tätigkeitsstätten/ }).click();
  await page.getByRole("button", { name: "Tätigkeitsstätte hinzufügen" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Büro Dinslaken");
  const workplaceSearch = page.getByRole("combobox", { name: "Adresse der Tätigkeitsstätte", exact: true });
  await workplaceSearch.fill("Hauptstraße 12a Dinsl");
  await expect(page.getByRole("option", { name: /^Hauptstraße 12a/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "OpenStreetMap-Mitwirkende" }).last()).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  await capturePrMedia(page, "profil-taetigkeitsstaette-suche");
  await page.getByRole("option", { name: /^Hauptstraße 12a/ }).click();
  await expect(workplaceSearch).toHaveValue("Hauptstraße 12a, 46535 Dinslaken");
  await expect(page.getByLabel("Straße der Tätigkeitsstätte")).toBeHidden();
  await page.getByLabel("Beschäftigt seit", { exact: true }).fill("01.06.2025");
  await expect(page.getByLabel(/^Name für die KI/)).toBeHidden();
  await page.getByText("KI-Name anpassen").click();
  const kiName = page.getByLabel(/^Name für die KI/);
  await kiName.fill("Büro 1");
  await kiName.clear();
  await expect(kiName).toBeVisible();
  await expect(kiName).toBeFocused();
  await kiName.fill("Hauptjob");
  await expect(page.getByRole("img", { name: "Büro Dinslaken seit 01.06.2025" })).toBeHidden();
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBe(320);

  await iban.fill("DE89 3704 0044 0532 0130 01");
  await page.getByRole("button", { name: /^Bankverbindung/ }).click();
  await expect(iban).toBeHidden();
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Diese IBAN ist ungültig." })).toBeVisible();
  await expect(iban).toHaveAttribute("aria-invalid", "true");
  await expect(iban).toBeFocused();
  await page.getByRole("button", { name: /^Bankverbindung/ }).click();
  await expect(iban).toBeHidden();
  await save.click();
  await expect(iban).toBeFocused();
  await iban.fill("DE89 3704 0044 0532 0130 00");
  await save.click();
  await expect(page.getByText("Profil gespeichert.", { exact: true })).toBeVisible();

  await expect(save).toHaveCount(0);
  const stored = await (await page.request.get("/api/v1/profile")).json();
  expect(stored.profile.religion).toEqual([
    { ab: "2000-01-01", code: "03" },
    { ab: "2023-03-15", code: "11" },
  ]);
  expect(stored.profile.staetten).toMatchObject([
    {
      label: "Büro Dinslaken",
      strasse: "Hauptstraße 12a",
      plz: "46535",
      ort: "Dinslaken",
      von: "2025-06-01",
      ki_name: "Hauptjob",
    },
  ]);

  await page.setViewportSize({ width: 1280, height: 1024 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Persönliche Daten Vollständig" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByRole("button", { name: "Erste Tätigkeitsstätten 1 Eintrag" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(firstName).toBeHidden();
  await expect(iban).toBeHidden();
  await capturePrMedia(page, "profil-collapsed");
  await page.goto("/app/profil?feld=bank.iban");
  await expect(iban).toBeFocused();
  await [
    /^Persönliche Daten/,
    /^Anschrift/,
    /^Finanzamt & Steuernummer/,
    /^Religionszugehörigkeit/,
    /^Erste Tätigkeitsstätten/,
  ].reduce((opened, name) => opened.then(() => page.getByRole("button", { name }).click()), Promise.resolve());
  await Promise.all(fields.map(([label, value]) => expect(page.getByLabel(label, { exact: true })).toHaveValue(value)));
  await expect(addressSearch).toHaveValue("Hauptstraße 12a, Hinterhaus, 46535 Dinslaken");
  await expect(office).toHaveValue("Finanzamt Dinslaken");
  await expect(taxNumber).toHaveValue("5101012345678");
  await expect(iban).toHaveValue("DE89370400440532013000");
  await expect(page.getByLabel(/^BIC/)).toHaveValue("COBADEFFXXX");
  await expect(page.getByLabel(/^Kontoinhaber/)).toHaveValue("Erika Muster");
  await page.getByRole("button", { name: /^Büro Dinslaken seit 01\.06\.2025/ }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Büro Dinslaken");
  await expect(workplaceSearch).toHaveValue("Hauptstraße 12a, 46535 Dinslaken");
  await page.getByRole("button", { name: "Adresse der Tätigkeitsstätte: Einzeln bearbeiten" }).click();
  await expect(page.getByLabel("Straße der Tätigkeitsstätte")).toBeFocused();
  await expect(page.getByLabel("Straße der Tätigkeitsstätte")).toHaveValue("Hauptstraße 12a");
  await expect(page.getByLabel("Gültig ab")).toHaveValue("01.01.2000");
  await expect(religion).toContainText("Römisch-katholisch");
  await expect(churchExit).toHaveValue("15.03.2023");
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

test("wechselt zwischen gespeicherten Inlands- und Auslandskonten", async ({ page }) => {
  await signIn(page);
  const bank = { keine: false, iban: "DE89370400440532013000", iban_ausland: "AT611904300234573201" };
  const draft = { person: {}, adressen: [{ id: "home" }], bank, religion: [], staetten: [] };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  await page.goto("/app/profil");
  await page.getByRole("button", { name: /^Bankverbindung/ }).click();
  const account = page.getByRole("combobox", { name: "Konto" });
  const iban = page.getByLabel(/^IBAN/);
  await expect(iban).toHaveValue(bank.iban);
  await account.selectOption({ label: "Ausland" });
  await expect(iban).toHaveValue(bank.iban_ausland);
  await expect(page.getByLabel(/^BIC/)).toBeVisible();
  await account.selectOption({ label: "Inland" });
  await expect(iban).toHaveValue(bank.iban);
});

test("verlangt eine Postleitzahl oder bei Wohnsitz im Ausland den Staat", async ({ page }) => {
  await signIn(page);
  const profile = {
    person: { name: "Muster", vorname: "Erika", geburtsdatum: "1990-04-12" },
    adressen: [{ id: "home", strasse: "Feldweg", hausnr: "3", ort: "Dinslaken" }],
    bufa: "5101",
    stnr13: "5101012345678",
    bank: { keine: false, iban_ausland: "AT611904300234573201" },
    religion: [],
    staetten: [],
  };
  expect((await page.request.put("/api/v1/profile", { data: profile })).ok()).toBe(true);
  await page.goto("/app/profil");

  await page.getByRole("button", { name: /^Bankverbindung/ }).click();
  await expect(page.getByLabel(/^IBAN/)).toHaveValue(profile.bank.iban_ausland);
  await expect(page.getByLabel(/^BIC/)).toBeVisible();
  const postcode = page.getByLabel(/^Postleitzahl/);
  const country = page.getByLabel("Staat", { exact: true });
  const inland = page.getByLabel("In Deutschland", { exact: true });
  const abroad = page.getByLabel("Im Ausland", { exact: true });
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  const addressSearch = page.getByRole("combobox", { name: "Adresse", exact: true });
  await expect(postcode).toHaveValue("");
  await expect(postcode).toHaveAttribute("aria-required", "true");
  await expect(inland).toBeChecked();
  await expect(country).toHaveCount(0);

  await abroad.check();
  await expect(postcode).toHaveAttribute("aria-required", "false");
  await postcode.pressSequentially("1010");
  await country.pressSequentially("Österreich");
  await save.click();
  await expect(page.getByText("Profil gespeichert.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /^Anschrift/ }).click();
  await expect(addressSearch).toHaveValue("Feldweg 3, 1010 Dinslaken, Österreich");
  await page.goto("/app/profil?feld=adressen.0.plz");
  await expect(abroad).toBeChecked();
  await expect(country).toHaveValue("Österreich");
  await expect(page.getByLabel(/^Ausländische Postleitzahl/)).toHaveValue("1010");
  await expect(page.getByLabel(/^Deutsche Postleitzahl/)).toBeFocused();
  await page.goto("/app/profil");

  await page.getByRole("button", { name: /^Anschrift/ }).click();
  await addressSearch.fill("Feldweg 3");
  await page.getByRole("option", { name: /^Feldweg 3/ }).click();
  await expect(inland).toBeChecked();
  await expect(postcode).toBeFocused();
  await expect(page.getByRole("alert").filter({ hasText: "kennt die Suche keine Postleitzahl" })).toBeVisible();
  await capturePrMedia(page, "profil-adresse-ohne-postleitzahl");
  await postcode.pressSequentially("46535");
  await save.click();
  await expect(page.getByText("Profil gespeichert.", { exact: true })).toBeVisible();
  const stored = await (await page.request.get("/api/v1/profile")).json();
  expect(stored.profile.bank).toEqual(profile.bank);
  expect(stored.profile.adressen[0]).toEqual({
    id: "home",
    strasse: "Feldweg",
    hausnr: "3",
    plz: "46535",
    ort: "Dinslaken",
  });
});

test("leert ein gespeichertes Geburtsdatum dauerhaft", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const draft = {
    person: { vorname: "Erika", geburtsdatum: "1990-04-12" },
    adressen: [{ id: "home" }],
    bank: { keine: false },
    religion: [],
    staetten: [],
  };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  await page.goto("/app/profil");

  const birthday = page.getByLabel("Geburtsdatum", { exact: true });
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  await expect(birthday).toHaveValue("12.04.1990");
  await birthday.click();
  await birthday.press("ControlOrMeta+a");
  await birthday.press("Backspace");
  await expect(birthday).toHaveValue("");
  await page.getByLabel("Vorname", { exact: true }).focus();
  await expect(birthday).toHaveValue("");
  await expect(page.getByRole("button", { name: "Änderung an „Geburtsdatum“ verwerfen" })).toBeVisible();
  await capturePrMedia(page, "profil-geburtsdatum-geleert");
  await save.click();
  await expect(page.getByText(/^Profil gespeichert\./)).toBeVisible();
  await expect(save).toHaveCount(0);
  await expect(birthday).toHaveValue("");

  const stored = await (await page.request.get("/api/v1/profile")).json();
  expect(stored.profile.person).toEqual({ vorname: "Erika" });
  await page.reload();
  await expect(birthday).toHaveValue("");
});

test("zeigt Arbeitsverhältnisse auf dem Zeitstrahl und klappt beendete Stätten ein", async ({ page }) => {
  await signIn(page);
  const workplace = { strasse: "Werkstraße 1", plz: "46535", ort: "Dinslaken" };
  const draft = {
    person: {},
    adressen: [{ id: "home" }],
    bank: { keine: false },
    religion: [],
    staetten: [
      {
        id: "alt",
        label: "Beispielwerk GmbH",
        ...workplace,
        von: "2021-09-01",
        bis: "2025-05-31",
        ki_name: "Erster Job",
      },
      { id: "neu", label: "Nordbau AG", ...workplace, von: "2025-06-01" },
    ],
  };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  await page.goto("/app/profil?jahr=2025");
  await page.getByRole("button", { name: /^Erste Tätigkeitsstätten/ }).click();

  await expect(
    page.getByRole("img", {
      name: "Beispielwerk GmbH 01.09.2021 bis 31.05.2025, Nordbau AG seit 01.06.2025",
    }),
  ).toBeVisible();
  const ended = page.getByRole("button", { name: "Beendet · 1" });
  await expect(ended).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: /^Beispielwerk GmbH/ })).toBeHidden();
  await ended.click();
  await capturePrMedia(page, "profil-taetigkeitsstaetten-zeitstrahl");

  await page.getByRole("button", { name: /^Nordbau AG seit 01\.06\.2025/ }).click();
  const nordbauBis = page.getByRole("group", { name: "Nordbau AG" }).getByLabel(/^bis/);
  await nordbauBis.fill("31.05.2025");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Das Ende darf nicht vor dem Beginn liegen." })).toBeVisible();

  await nordbauBis.clear();
  await nordbauBis.pressSequentially("31.1");
  await expect(page.getByRole("button", { name: /^Nordbau AG Zeitraum unvollständig/ })).toBeVisible();
  await expect(page.getByRole("img", { name: "Beispielwerk GmbH 01.09.2021 bis 31.05.2025" })).toBeVisible();
  await nordbauBis.pressSequentially("2.2025");
  await expect(nordbauBis).toBeFocused();
  await expect(page.getByRole("button", { name: "Beendet · 1" })).toBeVisible();
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByRole("button", { name: "Beendet · 2" })).toBeVisible();
  await page.goto("/app/profil?jahr=2025&feld=staetten.0.ki_name");
  await expect(page.getByLabel(/^Name für die KI/).first()).toBeFocused();
});

test("zeigt volle Kilometer am Arbeitsplatz und lässt bei Ausfall die manuelle Eingabe zu", async ({ page }) => {
  await signIn(page);
  const draft = {
    person: {},
    adressen: [
      { id: "home", strasse: "Hauptstraße", hausnr: "12", hausnr_zusatz: "a", plz: "46535", ort: "Dinslaken" },
    ],
    bank: { keine: true },
    religion: [],
    staetten: [{ id: "werk", label: "Werk", strasse: "Werkweg 8", plz: "46535", ort: "Dinslaken", von: "2024-01-01" }],
  };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  await page.goto("/app/profil?jahr=2025");
  await page.getByRole("button", { name: /^Erste Tätigkeitsstätten/ }).click();
  await page.getByRole("button", { name: /^Anschrift/ }).click();
  const row = page.getByRole("button", { name: /^Werk seit/ });
  await expect(row).toContainText("12 km");
  await expect(page.getByLabel(/Gewohnt/)).toHaveCount(0);
  await capturePrMedia(page, "profil-adresse-im-feld");
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  await page.getByRole("button", { name: "Adresse: Einzeln bearbeiten" }).click();
  const street = page.getByLabel("Straße", { exact: true });
  await street.fill("Werkweg");
  await page.route(
    "**/api/v1/profile",
    (route) => route.fulfill({ status: 409, json: { message: "Profil geändert. Lade die Seite neu." } }),
    { times: 1 },
  );
  await save.click();
  await expect(page.getByText("Profil geändert. Lade die Seite neu.")).toBeVisible();
  await expect(street).toHaveValue("Werkweg");
  await expect(row).not.toContainText("12 km");
  await page.getByLabel("Hausnummer", { exact: true }).fill("8");
  await page.getByLabel(/^Hausnummernzusatz/).clear();
  await save.click();
  await expect(row).toContainText("0 km");
  await page.goto("/app/belege?jahr=2025");
  const dialog = page.getByRole("dialog");
  async function manualEntry() {
    await page.getByRole("button", { name: "Eintrag erfassen" }).click();
    await dialog.getByLabel("Eintragsart").selectOption("n.wege");
    await dialog.getByLabel("Tätigkeitsstätte", { exact: true }).selectOption("werk");
    const distance = dialog.getByLabel("Einfache Entfernung (km)");
    await expect(distance).toHaveValue("");
    await distance.fill("7");
    await expect(distance).toHaveValue("7");
  }
  await manualEntry();
  await dialog.getByRole("button", { name: "Verwerfen" }).click();
  const outage = await page.request.put("/api/v1/profile", {
    data: { ...draft, adressen: [{ ...draft.adressen[0]!, strasse: "Ausfall" }] },
  });
  expect(outage.status()).toBe(200);
  expect((await outage.json()).commuteDistances).toEqual([]);
  await page.reload();
  await manualEntry();
  await dialog.getByLabel("Titel", { exact: true }).fill("Arbeitsweg ohne Vorschlag");
  await dialog.getByLabel("Davon mit dem Pkw (km)").fill("7");
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && /\/api\/v1\/years\/2025\/entries\/?$/.test(response.url()),
  );
  await dialog.getByRole("button", { name: "Eintrag speichern" }).click();
  const entry = await (await saved).json();
  try {
    expect(entry.payload.km).toBe(7);
    expect(entry.payload.wohnort_id).toBe("home");
  } finally {
    await page.request.delete("/api/v1/years/2025/entries/" + entry.id);
  }
});

test("ergänzt einen Umzug per Tastatur und erhält den Beginn beim Entfernen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await signIn(page);
  const profile = {
    person: {},
    adressen: [{ id: "first", strasse: "Altweg", hausnr: "5", plz: "46535", ort: "Dinslaken" }],
    bank: { keine: true },
    religion: [],
    staetten: [],
  };
  expect((await page.request.put("/api/v1/profile", { data: profile })).ok()).toBe(true);
  await page.goto("/app/profil");
  await page.getByRole("button", { name: /^Anschrift/ }).click();
  const add = page.getByRole("button", { name: "Adresse hinzufügen" });
  await add.press("Enter");
  const search = page.getByRole("combobox", { name: "Adresse", exact: true }).last();
  await expect(search).toBeFocused();
  await search.fill("Hauptstraße 12a");
  await page.getByRole("option", { name: /^Hauptstraße 12a/ }).click();
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  await save.click();
  await expect(page.getByText(/^Nur eine Adresse kann aktuell sein/)).toHaveCount(2);
  const start = page.getByLabel(/^Gewohnt seit/).last();
  await start.fill("01.04.2025");
  await page.getByRole("button", { name: "Bisherige Adresse am Vortag beenden" }).click();
  await expect(page.getByLabel(/^Gewohnt bis/).first()).toHaveValue("31.03.2025");
  await expect(page.getByLabel(/^Gewohnt bis/).first()).toBeFocused();
  await start.fill("31.03.2025");
  await save.click();
  await expect(page.getByText(/^Dieser Zeitraum überschneidet/)).toBeVisible();
  await start.fill("01.04.2025");
  await save.click();
  await expect(save).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: /^Anschrift/ }).click();
  await expect(page.getByRole("button", { name: /Altweg.*bis 31.03.2025/ })).toHaveAttribute("aria-expanded", "false");
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: /Altweg.*bis/ }).click();
  await page.getByRole("button", { name: "Adresse entfernen" }).last().click();
  await expect(add).toBeFocused();
  await expect(page.getByLabel(/^Gewohnt seit/)).toHaveValue("01.04.2025");
});
