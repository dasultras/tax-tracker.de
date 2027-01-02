import { expect, test, type Locator } from "@playwright/test";
import { defaultAngaben } from "../packages/shared/src/contracts/tax-year";
import { acknowledgeEricNotice } from "./eric-notice";
import { login } from "./login";
import { capturePrMedia } from "./pr-media";
import { expectAlignedAnswers, saveYear } from "./save-year";

type Answer = "Ja" | "Nein";
const option = (scope: Locator, name: RegExp, answer: Answer) =>
  scope.getByRole("radiogroup", { name }).getByRole("radio", { name: answer, exact: true });

test("erfasst Lohnsteuerbescheinigung, Arbeitswege und Arbeitsmittel", async ({ page }) => {
  await login(page);
  await page.goto("/app/belege");

  const entry = page.getByRole("dialog");
  const openEditor = () => page.getByRole("button", { name: "Eintrag erfassen" }).click();
  async function saveEntry(title: string) {
    await entry.getByRole("button", { name: "Fertig" }).click();
    await expect(entry).toBeHidden();
    await expect(page.getByRole("row").filter({ hasText: title })).toBeVisible();
  }

  await openEditor();
  const groups = entry.getByLabel("Eintragsart").locator("optgroup");
  await expect(groups).toHaveCount(6);
  await expect(groups.locator("option")).toHaveCount(19);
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
  await capturePrMedia(page, "inspector-lstb");
  await saveEntry("Jahresbescheinigung Example");

  await openEditor();
  await entry.getByLabel("Eintragsart").selectOption("n.wege");
  await entry.getByLabel("Titel", { exact: true }).fill("Pendeln zum Büro");
  await expect(entry.getByLabel("Tätigkeitsstätte (ID oder Bezeichnung)")).toHaveValue("hauptstaette");
  await entry.getByLabel("Einfache Entfernung (km)").fill("25");
  await entry.getByLabel("Davon mit eigenem oder überlassenem Auto (km)").fill("24");
  await entry.getByRole("button", { name: "Fertig" }).click();
  await expect(entry.getByText("Die Teilstrecken müssen zusammen die einfache Entfernung ergeben.")).toBeVisible();
  await entry.getByLabel("Davon mit eigenem oder überlassenem Auto (km)").fill("25");
  await saveEntry("Pendeln zum Büro");

  await openEditor();
  await entry.getByLabel("Eintragsart").selectOption("n.arbeitsmittel");
  await entry.getByLabel("Titel", { exact: true }).fill("Monitor fürs Büro");
  await entry.getByLabel("Kaufdatum").fill("2025-04-02");
  await entry.getByLabel("Kaufpreis (brutto)").fill("249,50");
  await entry.getByLabel("Umsatzsteuersatz").selectOption("19");
  const gwg = entry.getByRole("status", { name: "GWG-Prüfung" });
  await expect(gwg).toContainText("Netto (ohne 19 % USt)209,66 €");
  await expect(gwg).toContainText("Sofortabzug im Kaufjahr249,50 €");
  await entry.getByLabel("Kaufpreis (brutto)").fill("1.190,00");
  await expect(gwg).toContainText("Netto (ohne 19 % USt)1.000,00 €");
  await expect(gwg).toContainText("Abschreibung über die Nutzungsdauer");
  await expect(entry.getByRole("status").filter({ hasText: "Felder geändert" })).toBeVisible();
  await capturePrMedia(page, "gwg-live-hinweis");
  await entry.getByLabel("Kaufpreis (brutto)").fill("249,50");
  await entry.getByLabel("Computer, Zubehör oder Software").check();
  await expect(gwg).toHaveText("Computer oder Software: Sofortabzug im Kaufjahr249,50 €");
  await saveEntry("Monitor fürs Büro");

  await page.getByRole("button", { name: "Monitor fürs Büro bearbeiten" }).click();
  const price = entry.getByLabel("Kaufpreis (brutto)");
  await price.fill("999,00");
  await expect(entry.getByRole("status").filter({ hasText: "1 Feld geändert" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await entry.press("Escape");
  await expect(price).toBeVisible();
  await expect(price).toHaveValue("999,00");
  await entry.getByRole("button", { name: "Verwerfen" }).click();
  await expect(price).toHaveValue("249,50");
  await expect(entry.getByRole("button", { name: "Verwerfen" })).toBeDisabled();
  await entry.getByRole("button", { name: "Schließen", exact: true }).click();

  await acknowledgeEricNotice(page);
  const draft = {
    person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
    adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
    bufa: "5201",
    bank: { keine: false, iban: "DE89370400440532013000" },
    religion: [],
    staetten: [
      { id: "hauptstaette", label: "Büro", strasse: "Werkstraße 1", plz: "46535", ort: "Dinslaken", von: "2025-01-01" },
    ],
  };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  const fahrten = await page.request.post("/api/v1/kalender/ausnahmen", {
    data: { art: "fahrt", staette_id: "hauptstaette", ab: "2025-01-01", bis: "2025-03-21" },
  });
  expect(fahrten.ok()).toBe(true);
  const { id: fahrtenId } = (await fahrten.json()) as { id: string };

  await page.goto("/app");
  await expect(page.getByText("3 erfasste Einträge")).toBeVisible();
  await expect(page.getByText("2 Positionen · Vorschau")).toBeVisible();
  await expect(page.getByText("48.600,75 €")).toBeVisible();
  await expect(page.getByText("881,50 €")).toBeVisible();
  await expect(page.getByText("1.230,00 €")).toBeVisible();
  const progress = page.getByRole("status", { name: "Beantwortete Bereiche" });
  await expect(progress).toHaveText("0 von 5");
  await page.getByRole("button", { name: /^ELStAM-Freibetrag/ }).click();
  await page.getByRole("button", { name: /Hinweis zu .*Freibetrag eingetragen/ }).click();
  await expect(page.getByText(/Lohnabrechnung 2025.*Werbungskosten.*Kinderfreibeträge/)).toBeVisible();
  await page.keyboard.press("Escape");
  const allowance = page.getByRole("radiogroup", { name: /Freibetrag eingetragen/ });
  const hash = async () => (await (await page.request.get("/api/v1/years/2025/validation")).json()).eingabenSha256;
  const before = await hash();
  await allowance.getByLabel("Nein").check();
  await saveYear(page, ["ELStAM-Freibetrag eingetragen?Offen → Nein"]);
  expect((await (await page.request.get("/api/v1/years/2025")).json()).angaben).toEqual({
    ...defaultAngaben,
    confirmedNo: ["elstam_freibetrag"],
  });
  expect(await hash()).toBe(before);
  await page.reload();
  await page.getByLabel("Beruf", { exact: true }).fill("Entwicklerin");
  await saveYear(page, ["BerufOffen → Entwicklerin"]);

  await page.reload();
  await expect(page.getByLabel("Beruf", { exact: true })).toHaveValue("Entwicklerin");
  await expect(progress).toHaveText("2 von 5");
  await page.getByRole("button", { name: /^ELStAM-Freibetrag/ }).click();
  await expect(allowance.getByLabel("Nein")).toBeChecked();
  await page.getByRole("button", { name: /Antwort zurücknehmen.*ELStAM/ }).click();
  await expect(progress).toHaveText("1 von 5");
  await page.getByRole("link", { name: "Belege ansehen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Jahresbescheinigung Example" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Pendeln zum Büro" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Monitor fürs Büro" })).toBeVisible();

  await capturePrMedia(page, "belegliste");

  await page.getByRole("button", { name: "Monitor fürs Büro bearbeiten" }).click();
  await expect(entry.getByLabel("Kaufpreis (brutto)")).toHaveValue("249,50");
  await entry.getByLabel("Titel", { exact: true }).fill("Arbeitsmonitor");
  await saveEntry("Arbeitsmonitor");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Arbeitsmonitor löschen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Arbeitsmonitor" })).toHaveCount(0);

  await page.getByRole("combobox", { name: "Steuerjahr" }).click();
  await page.getByRole("option", { name: "2024" }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2024");
  await expect(page.getByText("Für dieses Steuerjahr sind noch keine Belege erfasst.")).toBeVisible();
  expect((await page.request.delete(`/api/v1/kalender/ausnahmen/${fahrtenId}`)).status()).toBe(204);
  expect((await page.request.put("/api/v1/profile", { data: { ...draft, staetten: [] } })).ok()).toBe(true);
});

test("wechselt 2022 nach einem fehlenden Titel von Homeoffice zu Arbeitsmitteln", async ({ page }) => {
  await login(page);
  await page.goto("/app/belege?jahr=2022");
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const entry = page.getByRole("dialog");
  const kind = entry.getByLabel("Eintragsart");
  await kind.selectOption("n.homeoffice");
  await entry.getByRole("button", { name: "Fertig" }).click();
  await expect(entry.getByLabel("Titel", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await kind.selectOption("n.arbeitsmittel");
  await expect(entry.getByRole("spinbutton", { name: "Beruflicher Anteil" })).toHaveValue("100");
  expect(await page.pageErrors()).toEqual([]);
});

test("berücksichtigt den beruflichen Anteil eines Arbeitsmittels in der Vorschau", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  await page.goto("/app/belege?jahr=2024");
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const entry = page.getByRole("dialog");
  await entry.getByLabel("Eintragsart").selectOption("n.arbeitsmittel");
  await entry.getByLabel("Titel", { exact: true }).fill("Schreibtisch");
  await entry.getByLabel("Kaufdatum").fill("2024-04-02");
  await entry.getByLabel("Kaufpreis (brutto)").fill("595,00");
  await entry.getByLabel("Umsatzsteuersatz").selectOption("19");
  const share = entry.getByRole("spinbutton", { name: "Beruflicher Anteil" });
  await expect(share).toHaveValue("100");
  await share.fill("50");
  const gwg = entry.getByRole("status", { name: "GWG-Prüfung" });
  await expect(gwg).toContainText("Netto (ohne 19 % USt)500,00 €");
  await expect(gwg).toContainText("Sofortabzug im Kaufjahr297,50 €");
  await capturePrMedia(page, "arbeitsmittel-anteil");
  const hint = page.getByText(/Bei gemischter Nutzung/);
  await expect(hint).toBeHidden();
  const info = entry.getByRole("button", { name: /Hinweis zu „Beruflicher Anteil/ });
  await info.click();
  await expect(hint).toBeVisible();
  await capturePrMedia(page, "arbeitsmittel-hinweis");
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  await expect(info).toBeFocused();
  await expect(share).toHaveValue("50");
  await entry.getByRole("button", { name: "Fertig" }).click();
  await page.getByRole("button", { name: "Schreibtisch bearbeiten" }).click();
  await expect(share).toHaveValue("50");
  await share.fill("101");
  await entry.getByRole("button", { name: "Fertig" }).click();
  await expect(share).toHaveAccessibleDescription(/ganze Zahl von 1 bis 100/);
  await entry.getByRole("button", { name: "Verwerfen" }).click();
  await page.goto("/app?jahr=2024");
  await expect(page.getByText("297,50 €")).toBeVisible();
  await page.goto("/app/belege?jahr=2024");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Schreibtisch löschen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Schreibtisch" })).toHaveCount(0);
});

test.describe("Jahresangaben auf dem Handy", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("überschreibt keine Antworten aus einem anderen Tab", async ({ page }) => {
    await login(page, /^Kim/);
    await page.goto("/app?jahr=2022");
    const path = "/api/v1/years/2022";
    const job = page.getByLabel("Beruf", { exact: true });
    await job.fill("Entwicklung");
    await page.getByRole("button", { name: "Änderungen prüfen" }).click();
    const other = { ...defaultAngaben, antraege: { spar_zulage: true } };
    expect((await page.request.put(path, { data: other })).ok()).toBe(true);
    await page.getByRole("button", { name: "Entwurf speichern" }).click();
    await expect(page.getByText(/Jahresangaben haben sich geändert/)).toBeVisible();
    await expect(job).toHaveValue("Entwicklung");
    expect((await (await page.request.get(path)).json()).angaben).toEqual(other);
    await page.reload();
    await job.fill("Entwicklung");
    await saveYear(page);
    expect((await (await page.request.get(path)).json()).angaben).toEqual({ ...other, beruf: "Entwicklung" });
    expect((await page.request.delete(path)).ok()).toBe(true);
  });

  test("zählt alle fünf Bereiche und lässt unberührte Antworten offen", async ({ page }) => {
    await login(page, /^Kim/);
    await page.goto("/app?jahr=2023");
    const form = page.getByRole("region", { name: "Jahresangaben" });
    const status = form.getByRole("status", { name: "Beantwortete Bereiche" });
    const section = (name: string) => form.getByRole("button", { name: new RegExp("^" + name) });
    await expect(status).toHaveText("0 von 5");
    await form.getByLabel("Beruf", { exact: true }).fill("Entwicklung");
    await section("Beruf").click();
    await expect(section("Beruf")).toHaveAccessibleName(/Erledigt/);
    await section("Verluste").click();
    await section("Verluste").click();
    await expect(section("Verluste")).toContainText("Offen");
    await expect(status).toHaveText("1 von 5");
    await section("ELStAM").click();
    const undoAllowance = form.getByRole("button", { name: /Antwort zurücknehmen.*ELStAM/ });
    await expect(form.getByRole("radio")).toHaveCount(2);
    await expect(undoAllowance).toHaveCount(0);
    await form.getByRole("radio", { name: "Nein" }).check();
    await expect(undoAllowance).toHaveText("");
    await expect(undoAllowance.locator("svg")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(undoAllowance).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(undoAllowance).toHaveCount(0);
    await expect(form.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(form.getByRole("radio", { name: "Nein" })).toBeFocused();
    await form.getByRole("radio", { name: "Nein" }).check();
    await section("ELStAM").click();
    await section("Anlage KAP").click();
    await form.getByRole("textbox", { name: "Pauschbetrag für übrige Erträge (€)" }).fill("0");
    await section("Anlage KAP").click();
    await expect(section("Anlage KAP")).toContainText("1 von 3");
    await expect(status).toHaveText("2 von 5");
    await page.setViewportSize({ width: 320, height: 800 });
    await expect(section("Beruf").getByRole("img", { name: "Erledigt" })).toBeVisible();
    await expect(section("Beruf").locator("svg").first()).toHaveClass(/lucide-briefcase-business/);
    await form.evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - 72, behavior: "instant" }));
    expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await capturePrMedia(page, "jahresangaben-fortschritt", "viewport");
    async function dismiss(name: string) {
      await section(name).click();
      await form.getByRole("button", { name: /^(Nichts davon trifft zu|Rest trifft nicht zu)$/ }).click();
      await section(name).click();
      await expect(section(name)).toHaveAccessibleName(/Erledigt/);
    }
    await dismiss("Anlage KAP");
    await dismiss("Verluste");
    await dismiss("Weitere Anträge");
    await expect(status).toHaveText("5 von 5");
    await saveYear(page, [
      "BerufOffen → Entwicklung",
      "GünstigerprüfungOffen → Nein",
      "Steuerabzug prüfen lassenOffen → Nein",
      "Pauschbetrag für übrige Erträge (€)Offen → 0,00 €",
      "ELStAM-Freibetrag eingetragen?Offen → Nein",
      "Verlustvortrag laut Bescheid?Offen → Nein",
      "Verlustvortrag feststellenOffen → Nein",
      "Rücktragsverzicht (allgemein)Offen → Nein",
      "Rücktragsverzicht (Leistungen)Offen → Nein",
      "Rücktragsverzicht (Verkäufe)Offen → Nein",
      "Arbeitnehmer-SparzulageOffen → Nein",
      "Kirchensteuer (KAP)Offen → Nein",
    ]);
    const stored = async () => (await (await page.request.get("/api/v1/years/2023")).json()).angaben;
    expect(await stored()).toMatchObject({
      kap: { guenstiger: false, sparer_pb_nicht_erklaert_cent: 0 },
      antraege: { spar_zulage: false, kist_kap: false, verlustfeststellung: false },
    });
    await page.reload();
    await expect(status).toHaveText("5 von 5");
    const review = form.getByRole("button", { name: "Änderungen prüfen" });
    await expect(review).toBeDisabled();
    await section("Weitere Anträge").click();
    await form.getByRole("button", { name: /Antwort zurücknehmen.*Sparzulage/ }).click();
    await expect(status).toHaveText("4 von 5");
    await expect(section("Weitere Anträge")).toContainText("1 von 2");
    await expect(option(form, /Kirchensteuer/, "Nein")).toBeChecked();
    await form.getByRole("button", { name: "Rest trifft nicht zu" }).click();
    await expect(section("Weitere Anträge")).toBeFocused();
    await expect(option(form, /Sparzulage/, "Nein")).toBeChecked();
    await expect(review).toBeDisabled();

    await section("Anlage KAP").click();
    await section("ELStAM").click();
    await section("Verluste").click();
    const cheaper = (answer: Answer) => option(form, /Günstigerprüfung/, answer);
    const tax = (answer: Answer) => option(form, /Steuerabzug/, answer);
    await cheaper("Ja").check();
    await expect(status).toHaveText("4 von 5");
    await expect(form.getByText(/sonst fehlt die Günstigerprüfung/)).toBeVisible();
    await form.evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - 72, behavior: "instant" }));
    await capturePrMedia(page, "jahresangaben-kap-ohne-ertraege", "viewport");
    await cheaper("Nein").check();
    await tax("Ja").check();
    await expect(form.getByText(/Ergänze die Jahressteuerbescheinigung/)).toBeVisible();
    await expect(status).toHaveText("4 von 5");
    await tax("Nein").check();
    await expect(status).toHaveText("5 von 5");
    const amount = form.getByRole("textbox", { name: "Pauschbetrag für übrige Erträge (€)" });
    const excluded = form.getByRole("button", { name: /^Pauschbetrag.*Trifft nicht zu/ });
    await expect(amount).toHaveValue("0,00");
    await excluded.click();
    await expect(amount).toHaveValue("");
    await expect(excluded).toHaveAttribute("aria-pressed", "true");
    await expect(section("Anlage KAP")).toHaveAccessibleName(/Erledigt/);
    await saveYear(page, ["Pauschbetrag für übrige Erträge (€)0,00 € → Trifft nicht zu"]);
    await page.reload();
    await section("Anlage KAP").click();
    await section("ELStAM").click();
    await section("Verluste").click();
    await section("Weitere Anträge").click();
    await expect(excluded).toHaveAttribute("aria-pressed", "true");
    await excluded.click();
    await expect(section("Anlage KAP")).toContainText("2 von 3");
    const questions = form.getByRole("radiogroup");
    await expect(questions).toHaveCount(10);
    await expect(form.getByRole("radio")).toHaveCount(20);
    await option(form, /Günstigerprüfung/, "Nein").press("ArrowLeft");
    await expect(option(form, /Günstigerprüfung/, "Ja")).toBeChecked();
    const undo = form.getByRole("button", { name: /Antwort zurücknehmen/ });
    await expect(undo).toHaveCount(10);
    await expectAlignedAnswers(form, false);
    await undo.evaluateAll((buttons) => buttons.forEach((button) => button instanceof HTMLElement && button.click()));
    await expect(undo).toHaveCount(0);
    await expect(form.getByRole("radio", { checked: false })).toHaveCount(20);
    await expect(status).toHaveText("1 von 5");
    await expectAlignedAnswers(form, false);
    expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await capturePrMedia(page, "jahresangaben-offen-320");
    await saveYear(page);
    expect(await stored()).toEqual({ ...defaultAngaben, beruf: "Entwicklung" });
    await page.reload();
    await expect(status).toHaveText("1 von 5");
  });

  const bank = {
    kind: "kap.bescheinigung",
    titel: "Bankbescheinigung",
    via: "web",
    herkunft: "beleg",
    payload: {
      institut_label: "Bank",
      ertraege_cent: 148000,
      aktien_gewinn_cent: 0,
      verlustbescheinigung_aktien_cent: 0,
      verlustbescheinigung_sonst_cent: 0,
      sparer_pb_cent: 100000,
      kapest_cent: 12000,
      soli_cent: 660,
      kist_cent: 0,
    },
  };

  test("zeigt Kirchensteuerhinweise nur am passenden Antrag und wahrt die Antragsfrist", async ({ page }) => {
    await login(page, /^Kim/);
    await acknowledgeEricNotice(page);
    const profile = {
      person: { name: "Muster", vorname: "Kim", geburtsdatum: "1990-01-01" },
      adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
      bufa: "5101",
      bank: { keine: true },
      staetten: [],
    };
    const setReligion = async (code: string) => {
      const data = { ...profile, religion: [{ ab: "2020-01-01", code }] };
      expect((await page.request.put("/api/v1/profile", { data })).ok()).toBe(true);
    };
    await setReligion("03");
    expect((await page.request.post("/api/v1/years/2026/entries", { data: bank })).ok()).toBe(true);
    await page.goto("/app?jahr=2026");
    const form = page.getByRole("region", { name: "Jahresangaben" });
    const section = form.getByRole("button", { name: /^Weitere Anträge/ });
    const kist = form.getByRole("radiogroup", { name: "Kirchensteuer (KAP)" });
    const answer = (value: Answer) => option(form, /Kirchensteuer/, value);
    const status = page.getByRole("region", { name: "Veranlagung" });
    await expect(status).toContainText("31.12.2030");
    await expect(status).not.toContainText("keine Abgabepflicht");
    await expect(section).toContainText("1 Hinweis");
    await expect(form.getByRole("status")).toHaveText("0 von 5");
    await section.click();
    await expect(kist).toHaveAccessibleDescription(/0 € Kirchensteuer/);
    await expect(kist.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(form.getByRole("button", { name: "Änderungen prüfen" })).toBeDisabled();
    await form.getByRole("button", { name: /^Beruf/ }).click();
    await form.evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - 72, behavior: "instant" }));
    await capturePrMedia(page, "jahresangaben-hinweise", "viewport");
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    const info = form.getByRole("button", { name: /Hinweis zu .*Kirchensteuer/ });
    await info.click();
    await expect(page.getByText(/Hat die Bank Kirchensteuer/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(info).toBeFocused();
    await answer("Nein").check();
    await expect(section).not.toContainText("Hinweis");
    await saveYear(page, ["Kirchensteuer (KAP)Offen → Nein"]);
    await page.goto("/app?jahr=2026&feld=antraege.kist_kap");
    await expect(answer("Nein")).toBeFocused();
    await expect(section).not.toContainText("Hinweis");
    await setReligion("11");
    await page.reload();
    await expect(section).not.toContainText("Hinweis");
    await answer("Ja").check();
    await expect(kist).toHaveAccessibleDescription(/Religionsangaben und den Antrag/);
    await saveYear(page, ["Kirchensteuer (KAP)Nein → Ja"]);
    await page.reload();
    await expect(status).toContainText("31.12.2030");
    await expect(answer("Ja")).toBeChecked();
    await expect(kist).toHaveAccessibleDescription(/Religionsangaben und den Antrag/);
    await answer("Nein").check();
    await expect(section).not.toContainText("Hinweis");
  });

  test("schlägt den Vorjahresberuf vor und erklärt KAP vor der Bestätigung", async ({ page }) => {
    await login(page, /^Robin/);
    const saved = await page.request.put("/api/v1/years/2025", {
      data: { ...defaultAngaben, beruf: "Entwicklung", antraege: { verlustfeststellung: true } },
    });
    expect(saved.ok()).toBe(true);
    await page.goto("/app?jahr=2026");
    const form = page.getByRole("region", { name: "Jahresangaben" });
    const showForm = (start = form) =>
      start.evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - 80, behavior: "instant" }));
    const job = form.getByLabel("Beruf", { exact: true });
    await expect(job).toHaveValue("");
    const progress = form.getByRole("status");
    await expect(progress).toHaveText("0 von 5");
    await expect(form.getByText("Antrag für 2025 erfasst")).toBeVisible();
    await expect(form.getByRole("button", { name: "Änderungen prüfen" })).toBeDisabled();
    const entry = await page.request.post("/api/v1/years/2026/entries", { data: bank });
    expect(entry.ok()).toBe(true);
    await page.reload();
    await expect(progress).toHaveText("0 von 5");
    await showForm();
    await capturePrMedia(page, "jahresangaben-vorjahr", "viewport");
    await form.getByRole("button", { name: "Übernehmen" }).click();
    await expect(job).toHaveValue("Entwicklung");
    await job.clear();
    await form.getByRole("button", { name: /^ELStAM-Freibetrag/ }).click();
    await form.getByRole("radio", { name: "Nein" }).check();
    await saveYear(page, ["ELStAM-Freibetrag eingetragen?Offen → Nein"]);
    await page.reload();
    await expect(job).toHaveValue("");
    await expect(form.getByRole("button", { name: /Kein Freibetrag/ })).toBeVisible();
    await job.fill("Softwareentwicklung");
    const kap = form.getByRole("button", { name: /^Anlage KAP/ });
    await form.getByRole("button", { name: /^Beruf/ }).click();
    await kap.click();
    await expect(form.getByRole("button", { name: /^(Nichts davon trifft zu|Rest trifft nicht zu)$/ })).toHaveCount(0);
    const tax = (value: Answer) => option(form, /Steuerabzug/, value);
    const cheaper = (value: Answer) => option(form, /Günstigerprüfung/, value);
    const hint = page.getByText(/Sparer-Pauschbetrag nicht voll/);
    await expect(hint).toBeHidden();
    await form.getByRole("button", { name: /Hinweis zu .*Steuerabzug/ }).click();
    await expect(hint).toBeVisible();
    await expect(form.getByRole("radio", { checked: true })).toHaveCount(0);
    const section = form.locator('[data-slot="accordion-content"]:visible');
    expect(await section.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await showForm();
    await capturePrMedia(page, "jahresangaben-hilfe", "viewport");
    await page.keyboard.press("Escape");
    await expect(hint).toBeHidden();
    await cheaper("Ja").check();
    await tax("Nein").check();
    await expect(kap).toContainText("2 von 3");
    const amount = form.getByRole("textbox", { name: /^Pauschbetrag für übrige Erträge/ });
    await amount.fill("100");
    await expect(form.getByText(/Bei Günstigerprüfung muss/)).toBeVisible();
    await expect(kap).not.toHaveAccessibleName(/Erledigt/);
    await showForm();
    await capturePrMedia(page, "jahresangaben-kap-pauschbetrag", "viewport");
    await amount.fill("0");
    await expect(kap).toHaveAccessibleName(/Erledigt/);
    await amount.clear();
    await expect(form.getByRole("button", { name: "Rest trifft nicht zu" })).toHaveCount(0);
    await form.getByRole("button", { name: /Antwort zurücknehmen.*Steuerabzug/ }).click();
    await expect(kap).toContainText("1 von 3");
    await expect(cheaper("Ja")).toBeChecked();
    await tax("Nein").check();
    await cheaper("Nein").check();
    await form.getByRole("button", { name: /^Pauschbetrag.*Trifft nicht zu/ }).click();
    await expect(kap.getByRole("img", { name: "Angaben prüfen" })).toBeVisible();
    await expect(form.getByRole("alert").filter({ hasText: "Wähle eine Prüfung für die Anlage KAP." })).toHaveCount(1);
    await expect(progress).toHaveText("2 von 5");
    await showForm();
    await capturePrMedia(page, "jahresangaben-kap-pruefung-fehlt", "viewport");
    await form.getByRole("button", { name: /Antwort zurücknehmen.*Günstigerprüfung/ }).click();
    await form.getByRole("button", { name: /^Pauschbetrag.*Trifft nicht zu/ }).click();
    await tax("Ja").check();
    await expect(form.getByRole("alert")).toHaveCount(0);
    await expect(progress).toHaveText("2 von 5");
    await expect(kap).toContainText("1 von 3");
    await showForm();
    await capturePrMedia(page, "jahresangaben-kap", "viewport");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await form.getByRole("button", { name: "Änderungen prüfen" }).click();
    const review = page.getByRole("alertdialog", { name: "Änderungen 2026" });
    await expect(review.getByRole("listitem")).toHaveText([
      "BerufOffen → Softwareentwicklung",
      "Steuerabzug prüfen lassenOffen → Ja",
    ]);
    await expect(hint).toBeHidden();
    await capturePrMedia(page, "jahresangaben-bestaetigen", "viewport");
    await review.getByRole("button", { name: "Entwurf speichern" }).click();
    await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();
    await page.reload();
    await expect(form.getByText("Softwareentwicklung")).toBeVisible();
    await form.getByRole("button", { name: /Hinweis zu .*Verlustvortrag laut Bescheid/ }).click();
    await expect(page.getByText(/Feststellungsbescheid zum 31.12.2025/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      form.getByRole("radiogroup", { name: /Verlustvortrag laut/ }).getByRole("radio", { checked: true }),
    ).toHaveCount(0);
    await expect(form.getByRole("button", { name: "Übernehmen" })).toHaveCount(0);

    await page.setViewportSize({ width: 320, height: 800 });
    await kap.click();
    await form.getByRole("button", { name: /^Weitere Anträge/ }).click();
    await expect(form.getByRole("radiogroup")).toHaveCount(9);
    await expect(form.getByRole("checkbox")).toHaveCount(1);
    await expectAlignedAnswers(form, false);
    await showForm(form.getByRole("button", { name: /^Verluste/ }));
    await capturePrMedia(page, "jahresangaben-antraege", "viewport");
    await page.setViewportSize({ width: 1024, height: 900 });
    await expectAlignedAnswers(form, true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expectAlignedAnswers(form, true);
    await showForm(kap);
    await capturePrMedia(page, "jahresangaben-breit", "viewport");
  });
});

test("speichert per Tastenkürzel und fokussiert dasselbe Feld im nächsten Beleg", async ({ page }) => {
  await login(page);
  const entries = "/api/v1/years/2023/entries";
  async function addItem(titel: string, datum: string) {
    const response = await page.request.post(entries, {
      data: {
        kind: "n.arbeitsmittel",
        titel,
        datum,
        herkunft: "nutzer",
        via: "web",
        payload: { betrag_cent: 24_900, ust_pct: 19, beruflicher_anteil_pct: 100 },
      },
    });
    expect(response.ok()).toBe(true);
    return ((await response.json()) as { id: string }).id;
  }
  const ids = await Promise.all([addItem("Schreibtisch", "2023-04-02"), addItem("Bürostuhl", "2023-04-01")]);
  try {
    await page.goto("/app/belege?jahr=2023&filter=n.arbeitsmittel");
    await page.getByRole("button", { name: "Schreibtisch bearbeiten" }).click();
    const dialog = page.getByRole("dialog");
    const price = dialog.getByLabel("Kaufpreis (brutto)");
    const save = dialog.getByRole("button", { name: "Fertig (speichern und schließen)", exact: true });
    const next = dialog.getByRole("button", { name: "Weiter (speichern und nächsten Beleg öffnen)", exact: true });
    await dialog.getByLabel("Umsatzsteuersatz").press("Alt+ArrowDown");
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("heading", { name: "Schreibtisch" })).toBeVisible();
    await price.fill("259,00");
    await expect(next.getByText("Strg", { exact: true })).toBeVisible();
    await expect(next.locator("kbd .lucide-corner-down-left")).toBeVisible();
    await expect(save.locator("kbd")).toHaveCount(0);
    await expect(next).toHaveAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
    await expect(save).not.toHaveAttribute("aria-keyshortcuts");
    await capturePrMedia(page, "beleg-speichern-weiter", "viewport");
    await price.press("Control+Enter");
    await expect(dialog.getByRole("heading", { name: "Bürostuhl" })).toBeVisible();
    await expect(price).toBeFocused();
    await expect(save.locator("kbd:visible")).toHaveCount(2);
    await expect(save).toHaveAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
    await price.clear();
    await price.press("Control+Enter");
    await expect(price).toHaveAttribute("aria-invalid", "true");
    await price.fill("189,00");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(save.locator("kbd:visible")).toHaveCount(0);
    await expect(save).toBeInViewport();
    await price.press("Meta+Enter");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("row").filter({ hasText: "Schreibtisch" })).toContainText("259,00 €");
    await expect(page.getByRole("row").filter({ hasText: "Bürostuhl" })).toContainText("189,00 €");
  } finally {
    await Promise.all(ids.map((id) => page.request.delete(`${entries}/${id}`)));
  }
});

test("zeigt wegen Lohnersatz erst mit Arbeitslohn die Pflichtveranlagung mit Frist", async ({ page }) => {
  await login(page);
  await page.goto("/app/belege?jahr=2022");
  const filter = page.getByRole("link", { name: "ESt 1 A", exact: true });
  await filter.click();
  await expect(filter).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const entry = page.getByRole("dialog");
  await expect(entry.getByLabel("Eintragsart")).toHaveValue("est1a.lohnersatz");
  await entry.getByLabel("Titel", { exact: true }).fill("Arbeitslosengeld");
  await entry.getByLabel("Einkommensersatzleistung außerhalb der Lohnsteuerbescheinigung").fill("411,00");
  await entry.getByRole("button", { name: "Fertig" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Arbeitslosengeld" })).toBeVisible();

  await page.goto("/app?jahr=2022");
  const status = page.getByRole("region", { name: "Veranlagung" });
  await expect(status.getByText("Antragsveranlagung")).toBeVisible();
  const notice = "Noch kein Arbeitslohn erfasst. Mit Arbeitslohn wäre die Abgabe Pflicht, Frist 02.10.2023.";
  await expect(status.getByText(notice)).toBeVisible();
  await expect(status.getByText(/keine Abgabepflicht/)).toHaveCount(0);
  const payslip = status.getByRole("link", { name: "Lohnsteuerbescheinigung erfassen" });
  await expect(payslip).toHaveAttribute("href", "/app/belege?jahr=2022");
  await capturePrMedia(page, "uebersicht-fehlender-arbeitslohn", "viewport");
  await page.setViewportSize({ width: 320, height: 744 });
  await expect(payslip).toBeInViewport({ ratio: 1 });
  await capturePrMedia(page, "uebersicht-fehlender-arbeitslohn-mobil", "viewport");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/app/erklaerung?jahr=2022");
  const main = page.getByRole("region", { name: "Hauptvordruck ESt 1 A" });
  await expect(main.getByText(notice)).toBeVisible();

  const lohn = await page.request.post("/api/v1/years/2022/entries", {
    data: {
      kind: "lstb",
      titel: "Lohn 2022",
      herkunft: "nutzer",
      via: "web",
      payload: {
        arbeitgeber_label: "Beispielwerk",
        steuerklasse: 2,
        brutto_cent: 4_500_000,
        lohnsteuer_cent: 600_000,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 418_500,
        rv_ag_cent: 418_500,
        kv_an_cent: 360_000,
        pv_an_cent: 76_500,
        av_an_cent: 54_000,
      },
    },
  });
  expect(lohn.ok()).toBe(true);
  const regel = await page.request.post("/api/v1/kalender/regeln", {
    data: { art: "homeoffice", wochentage: [1, 2], alle_n_wochen: 1, ab: "2022-01-01", bis: "2022-12-31" },
  });
  expect(regel.ok()).toBe(true);
  await page.goto("/app?jahr=2022");
  await expect(status.getByText("Pflichtveranlagung")).toBeVisible();
  await expect(status.getByText(notice)).toHaveCount(0);
  await expect(payslip).toHaveCount(0);
  await expect(status.getByText("Für eine verspätete Abgabe kann ein Verspätungszuschlag anfallen.")).toBeVisible();
  await expect(status.getByText("02.10.2023")).toBeVisible();
  await expect(status.getByText("Abgabe nachholen", { exact: false })).toBeVisible();
  await expect(status.getByText("31.12.2029")).toBeVisible();
  await expect(status.getByText("Lohnersatzleistungen über 410 €", { exact: false })).toBeVisible();
  await capturePrMedia(page, "uebersicht-abgelaufene-pflichtfrist");
  await page.getByLabel("Ergänzende Angaben").selectOption("vertieft");
  await page.getByLabel("Erläuterung", { exact: true }).fill("Bitte prüfen.");
  await page.getByRole("button", { name: /Weitere Anträge/ }).click();
  const form = page.getByRole("region", { name: "Jahresangaben" });
  const allowance = (value: Answer) => option(form, /Sparzulage/, value);
  const waiver = (value: Answer) => option(form, /Rücktragsverzicht.*allgemein/, value);
  await allowance("Ja").check();
  await page.getByRole("button", { name: /^Verluste/ }).click();
  await option(form, /Verlustvortrag laut/, "Ja").check();
  await waiver("Ja").check();
  await page.getByRole("button", { name: "Änderungen prüfen" }).click();
  const review = page.getByRole("alertdialog");
  await expect(review.getByText(/Arbeitnehmer-Sparzulage/)).toBeVisible();
  await expect(review.getByText("Rücktragsverzicht (allgemein)")).toBeVisible();
  await review.getByRole("button", { name: "Zurück" }).click();
  await form.getByRole("button", { name: /Antwort zurücknehmen.*Rücktragsverzicht.*allgemein/ }).click();
  await page.getByRole("button", { name: "Änderungen prüfen" }).click();
  await expect(review.getByText(/Verzicht/)).toHaveCount(0);
  await review.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Erläuterung", { exact: true })).toHaveValue("Bitte prüfen.");
  await page.getByRole("button", { name: /Weitere Anträge/ }).click();
  await expect(allowance("Ja")).toBeChecked();
  await form.getByRole("button", { name: /Antwort zurücknehmen.*Sparzulage/ }).click();
  await page.getByRole("button", { name: "Änderungen prüfen" }).click();
  await expect(review.getByRole("listitem")).toHaveText("Arbeitnehmer-SparzulageJa → Offen");
  await review.getByRole("button", { name: "Zurück" }).click();
  await allowance("Ja").check();
  await page.getByRole("button", { name: /^Verluste/ }).click();
  await expect(option(form, /Verlustvortrag laut/, "Ja")).toBeChecked();
  await page.getByLabel("Ergänzende Angaben").selectOption("keine");
  await saveYear(page, ["Ergänzende AngabenVertiefte Prüfung → Keine", "ErläuterungBitte prüfen. → Leer"]);
  await page.reload();
  await expect(page.getByLabel("Ergänzende Angaben")).toHaveValue("keine");

  await page.goto("/app/erklaerung?jahr=2022");
  await expect(main.getByText("411,00 €")).toBeVisible();
  await expect(main.getByText(notice)).toHaveCount(0);
  await expect(main.getByText("02.10.2023")).toBeVisible();
  await expect(main.getByText("31.12.2029")).toBeVisible();
  const vorsorge = page.getByRole("region", { name: "Vorsorgeaufwand" });
  await expect(vorsorge.getByText("3.682,80 €")).toBeVisible();
  await expect(page.getByText(/Zur Steuerklasse 2 gehört der Entlastungsbetrag/)).toBeVisible();
  await capturePrMedia(page, "erklaerung-vorsorge-und-hinweise");
  await page.getByRole("link", { name: "Zum Kalender" }).click();
  await expect(page).toHaveURL("/app/kalender?jahr=2022");
  const { id: lohnId } = (await lohn.json()) as { id: string };
  const { id: regelId } = (await regel.json()) as { id: string };
  expect((await page.request.delete(`/api/v1/years/2022/entries/${lohnId}`)).ok()).toBe(true);
  expect((await page.request.delete(`/api/v1/kalender/regeln/${regelId}`)).ok()).toBe(true);
});
