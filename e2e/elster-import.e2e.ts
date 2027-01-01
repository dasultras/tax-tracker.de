import { expect, test, type Page } from "@playwright/test";
import { CertificateListSchema } from "../packages/shared/src/contracts/certificate";
import { loginWithNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

const pin = "123456";
const entries = "/api/v1/years/2025/entries";
const certificates = "/api/v1/certificates";

async function clearImportData(page: Page) {
  const response = await page.request.get(certificates, { failOnStatusCode: true });
  const { certificates: uploaded } = CertificateListSchema.parse(await response.json());
  await Promise.all(uploaded.map(({ id }) => page.request.delete(`${certificates}/${id}`, { failOnStatusCode: true })));

  const yearEntries = await page.request.get(entries);
  if (yearEntries.status() === 404) return;
  await expect(yearEntries).toBeOK();
  const rows: { id: string }[] = await yearEntries.json();
  await Promise.all(rows.map(({ id }) => page.request.delete(`${entries}/${id}`, { failOnStatusCode: true })));
}

test.afterEach(async ({ page }) => clearImportData(page));

test("schaltet den Abruf ein und vergleicht Bescheinigungen mit eigenen Einträgen", async ({ page }) => {
  await loginWithNotice(page, /^Kim/);
  await clearImportData(page);
  const profile = await page.request.put("/api/v1/profile", {
    data: {
      person: { idnr: "86095742719", name: "Muster", vorname: "Kim", geburtsdatum: "1990-01-21" },
      adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
      bufa: "5101",
      bank: { keine: true },
      religion: [],
      staetten: [],
    },
  });
  expect(profile.ok()).toBe(true);
  const manual = await page.request.post(entries, {
    data: {
      kind: "lstb",
      titel: "Lohn aus der Papierbescheinigung",
      herkunft: "nutzer",
      via: "web",
      payload: {
        arbeitgeber_label: "Beispielwerk",
        steuerklasse: 1,
        brutto_cent: 4_860_000,
        lohnsteuer_cent: 721_400,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 451_987,
        rv_ag_cent: 451_987,
        kv_an_cent: 415_536,
        pv_an_cent: 116_642,
        av_an_cent: 63_181,
      },
    },
  });
  expect(manual.ok()).toBe(true);
  const sideJob = await page.request.post(entries, {
    data: {
      kind: "lstb",
      titel: "Nebenjob",
      herkunft: "nutzer",
      via: "web",
      payload: {
        arbeitgeber_label: "Nordlicht",
        steuerklasse: 6,
        brutto_cent: 620000,
        lohnsteuer_cent: 68200,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 57660,
        rv_ag_cent: 57660,
        kv_an_cent: 0,
        pv_an_cent: 14976,
        av_an_cent: 8112,
      },
    },
  });
  expect(sideJob.ok()).toBe(true);
  const insurance = await page.request.post(entries, {
    data: {
      kind: "vor.kv_meldung",
      titel: "Krankenkasse",
      herkunft: "nutzer",
      via: "web",
      payload: { kv_basis_cent: 31240, pv_cent: 6820, wahl_cent: 1500 },
    },
  });
  expect(insurance.ok()).toBe(true);

  await page.goto("/app/belege?jahr=2025");
  const dialog = page.getByRole("dialog", { name: "Vorausgefüllte Steuererklärung 2025" });
  const password = dialog.getByLabel("Passwort des Zertifikats");
  const openDialog = () => page.getByRole("button", { name: "Bescheinigungen abrufen" }).click();
  async function load() {
    await openDialog();
    await password.fill(pin);
    await dialog.getByRole("button", { name: "Abrufen" }).click();
  }

  await openDialog();
  await expect(dialog.getByRole("link", { name: "ELSTER-Zertifikat" })).toHaveAttribute("href", "/app/zertifikate");
  await dialog.getByRole("button", { name: "Schließen" }).first().click();
  await expect(dialog).toHaveCount(0);

  const certificate = await page.request.post(certificates, {
    multipart: {
      file: {
        name: "kim.pfx",
        mimeType: "application/x-pkcs12",
        buffer: Buffer.from(`fixture-${crypto.randomUUID()}`),
      },
      pin,
      label: "Mein Zertifikat",
    },
  });
  expect(certificate.ok()).toBe(true);
  await page.reload();

  await openDialog();
  await expect(password).toBeFocused();
  await password.fill("falsch");
  await dialog.getByRole("button", { name: "Abrufen" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(password).toHaveValue("");
  await password.fill(pin);
  await dialog.getByRole("button", { name: "Abrufen" }).click();
  await expect(dialog.getByRole("heading", { name: "Abruf von Bescheinigungen einschalten" })).toBeFocused();
  const info = dialog.getByRole("link", { name: "Mehr dazu bei ELSTER" });
  await expect(info).toHaveAttribute("href", "https://www.elster.de/eportal/infoseite/belegabruf_(privatpersonen)");
  await expect(info).toHaveAttribute("target", "_blank");
  await capturePrMedia(page, "elster-abruf-einschalten");
  await dialog.getByRole("button", { name: "Abruf einschalten" }).click();
  const activated = dialog.getByRole("heading", { name: "Der Abruf ist eingeschaltet" });
  await expect(activated).toBeFocused();
  await capturePrMedia(page, "elster-abruf-freigeschaltet");
  await dialog.evaluate((element) => {
    const trigger = document.querySelector<HTMLButtonElement>(`[aria-controls="${element.id}"]`);
    element.addEventListener("animationstart", () => trigger?.click(), { once: true });
  });
  await dialog.getByRole("button", { name: "Schließen" }).last().click();
  await expect(password).toBeVisible();
  await expect(password).toHaveValue("");
  await expect(password).toBeFocused();
  await expect(activated).toHaveCount(0);
  await capturePrMedia(page, "elster-abruf-wieder-geoeffnet");
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog).toHaveCount(0);

  await load();
  const yes = dialog.getByRole("button", { name: "Ja, derselbe" });
  const save = dialog.getByRole("button", { name: "2 übernehmen" });
  await expect(dialog.getByText("Eine Zuordnung fehlt noch")).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(dialog.getByText("Nicht übernommen: Rentenbezugsmitteilung, Stammdaten")).toBeVisible();
  const allowance = dialog.getByRole("link", { name: "Sparzulage prüfen" });
  await expect(allowance).toHaveAttribute("href", "/app?jahr=2025&feld=antraege.spar_zulage");
  await expect(allowance).toHaveAttribute("target", "_blank");
  await expect(dialog.getByRole("heading", { name: "Das kann Tax-Tracker noch nicht übernehmen" })).toBeVisible();
  await expect(dialog.getByText(/Leistungen mit Progressionsvorbehalt/)).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await capturePrMedia(page, "elster-abruf-unklar");
  await yes.click();
  const side = dialog.getByRole("checkbox", { name: /Nebenjob/ });
  await expect(side).toBeFocused();
  await expect(side).toBeChecked();
  await capturePrMedia(page, "elster-abruf-vergleich");
  await dialog.getByRole("cell", { name: "6.200,00 €" }).click();
  await expect(side).not.toBeChecked();
  await dialog.getByRole("cell", { name: "6.240,00 €" }).click();
  await expect(side).toBeChecked();
  await dialog.getByRole("button", { name: "Zuordnung ändern" }).click();
  await expect(yes).toBeFocused();
  await page.setViewportSize({ width: 375, height: 744 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(375);
  expect(await dialog.getByRole("table").evaluate((table) => table.scrollWidth <= table.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 375, height: 1360 });
  await capturePrMedia(page, "elster-abruf-mobil");
  await page.setViewportSize({ width: 1280, height: 1000 });
  await dialog.getByRole("button", { name: "Nein, neu aufnehmen" }).click();
  const fresh = dialog.getByRole("checkbox", { name: /Hafenkontor/ });
  await expect(fresh).toBeChecked();
  await dialog.getByRole("button", { name: /weitere Werte/ }).click();
  await expect(dialog.getByRole("cell", { name: "690,00 €" })).toBeVisible();
  await fresh.uncheck();
  await save.click();
  await expect(page.getByText("2 Bescheinigungen übernommen.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const wages = page.getByRole("row").filter({ hasText: "Lohn aus der Papierbescheinigung" });
  await expect(wages).toContainText("48.600,75 €");
  await expect(wages).toContainText("ELSTER");
  const job = page.getByRole("row").filter({ hasText: "Nebenjob" });
  await expect(job).toContainText("6.200,00 €");
  await load();
  await expect(dialog.getByRole("button", { name: /Alles gleich/ })).toHaveCount(3);
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await expect(dialog.getByText("Das kann Tax-Tracker noch nicht übernehmen")).toBeVisible();
  await page.mouse.move(0, 0);
  if (process.env.CAPTURE_PR_MEDIA === "1")
    await expect(page.getByText("2 Bescheinigungen übernommen.")).toBeHidden({ timeout: 8000 });
  await capturePrMedia(page, "elster-abruf-erneut");
  await yes.click();
  await expect(side).toBeChecked();
  await dialog.getByRole("button", { name: "1 übernehmen" }).click();
  await expect(page.getByText("1 Bescheinigung übernommen.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(job).toContainText("6.240,00 €");
  await expect(job).toContainText("ELSTER");
  if (process.env.CAPTURE_PR_MEDIA === "1")
    await expect(page.getByText("1 Bescheinigung übernommen.")).toBeHidden({ timeout: 8000 });
  await capturePrMedia(page, "elster-abruf-belegliste");
});
