import { expect, test } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { login } from "./login";
import { capturePrMedia } from "./pr-media";

test("erfasst Lohnsteuerbescheinigung, Arbeitswege und Arbeitsmittel", async ({ page }) => {
  await login(page);
  await page.goto("/app/belege");

  const entry = page.getByRole("dialog");
  const openEditor = () => page.getByRole("button", { name: "Eintrag erfassen" }).click();
  async function saveEntry(title: string) {
    await entry.getByRole("button", { name: "Eintrag speichern" }).click();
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
  await entry.getByRole("button", { name: "Eintrag speichern" }).click();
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
  await entry.getByRole("button", { name: "Schließen" }).click();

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
  await page.getByLabel("Beruf", { exact: true }).fill("Entwicklerin");
  await page.getByRole("button", { name: "Jahresangaben speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Beruf", { exact: true })).toHaveValue("Entwicklerin");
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

test("speichert per Tastenkürzel und fokussiert dasselbe Feld im nächsten Beleg", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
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
    const save = dialog.getByRole("button", { name: "Eintrag speichern", exact: true });
    const next = dialog.getByRole("button", { name: "Speichern & weiter", exact: true });
    await dialog.getByLabel("Umsatzsteuersatz").press("Alt+ArrowDown");
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("heading", { name: "Schreibtisch" })).toBeVisible();
    await price.fill("259,00");
    await expect(next.getByText("Strg+Enter")).toBeVisible();
    await expect(next).toHaveAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
    await expect(save).not.toHaveAttribute("aria-keyshortcuts");
    await capturePrMedia(page, "beleg-speichern-weiter", "viewport");
    await price.press("Control+Enter");
    await expect(dialog.getByRole("heading", { name: "Bürostuhl" })).toBeVisible();
    await expect(price).toBeFocused();
    await expect(save.getByText("Strg+Enter")).toBeVisible();
    await expect(save).toHaveAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
    await price.clear();
    await price.press("Control+Enter");
    await expect(price).toHaveAttribute("aria-invalid", "true");
    await price.fill("189,00");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(save.getByText("Strg+Enter")).toBeHidden();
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
  await entry.getByRole("button", { name: "Eintrag speichern" }).click();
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
  await page.getByLabel("Arbeitnehmer-Sparzulage beantragen").check();
  await page.getByLabel("Verlustvortrag aus dem Vorjahr wurde festgestellt").check();
  await page.getByRole("button", { name: "Jahresangaben speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Erläuterung", { exact: true })).toHaveValue("Bitte prüfen.");
  await expect(page.getByLabel("Arbeitnehmer-Sparzulage beantragen")).toBeChecked();
  await expect(page.getByLabel("Verlustvortrag aus dem Vorjahr wurde festgestellt")).toBeChecked();
  await page.getByLabel("Ergänzende Angaben").selectOption("keine");
  await page.getByRole("button", { name: "Jahresangaben speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();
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
