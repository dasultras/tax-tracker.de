import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

async function loginWithProfile(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);

  const savedProfile = await page.request.get("/api/v1/profile");
  expect(savedProfile.ok()).toBe(true);
  if (!(await savedProfile.json()).profile) {
    const response = await page.request.put("/api/v1/profile", {
      data: {
        person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
        adresse: { strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" },
        bufa: "5201",
        bank: { keine: false, iban: "DE89370400440532013000" },
        religion: [],
        staetten: [],
      },
    });
    expect(response.ok()).toBe(true);
  }
}

const entry = {
  kind: "n.sonstige",
  titel: "Bewerbungskosten (Vorschau)",
  herkunft: "nutzer",
  via: "web",
  payload: { betrag_cent: 8050, art: "bewerbung" },
};

test("prüft Anlage N, öffnet die PDF-Vorschau und zeigt Änderungen am Entwurf", async ({ page }) => {
  await loginWithProfile(page);
  const path = "/api/v1/years/2022";
  const created = await page.request.post(`${path}/entries`, { data: entry });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  try {
    await page.goto("/app/erklaerung");
    await page.getByRole("combobox", { name: "Steuerjahr" }).click();
    await page.getByRole("option", { name: "2022" }).click();
    await expect(page.getByRole("heading", { name: "Erklärung 2022" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Anlage N" })).toBeVisible();
    await expect(page.getByText("Entwurf", { exact: true })).toBeVisible();
    await expect(page.getByText("1.200,00 €")).toBeVisible();
    const previewButton = page.getByRole("button", { name: "PDF-Vorschau anzeigen" });
    await expect(previewButton).toBeDisabled();
    await expect(
      page.getByText("Prüfe die Erklärung zuerst mit ELSTER, bevor du die PDF-Vorschau öffnest."),
    ).toBeVisible();
    await capturePrMedia(page, "pdf-vorschau-vor-pruefung");
    await page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" }).click();
    await expect(page.getByText("Geprüft", { exact: true })).toBeVisible();

    const pdfRequest = page.waitForResponse((response) => response.url().endsWith(`${path}/preview.pdf`));
    await previewButton.click();
    const pdf = await pdfRequest;
    expect(pdf.ok()).toBe(true);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    const iframe = page.locator('iframe[title="PDF-Vorschau der Steuererklärung 2022"]');
    await expect(iframe).toBeVisible();
    await expect(iframe).toHaveAttribute("src", /^blob:/);
    await expect(page.getByRole("link", { name: "Herunterladen" })).toBeVisible();
    await capturePrMedia(page, "pdf-vorschau-inline");

    const rejection = "Prüfe die Erklärung mit ELSTER und korrigiere die gemeldeten Fehler.";
    await page.route(`**${path}/preview.pdf`, (route) =>
      route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ message: rejection }) }),
    );
    await page.getByRole("button", { name: "Vorschau neu laden" }).click();
    await expect(page.getByRole("alert").filter({ hasText: rejection })).toBeVisible();
    await expect(iframe).toHaveCount(0);
    await page.unroute(`**${path}/preview.pdf`);

    const updated = await page.request.put(`${path}/entries/${id}`, {
      data: {
        ...entry,
        payload: { ...entry.payload, betrag_cent: 13_000 },
      },
    });
    expect(updated.ok()).toBe(true);
    await page.reload();
    await expect(page.getByText("Entwurf", { exact: true })).toBeVisible();
    await expect(page.getByText("Seit der letzten Prüfung haben sich Angaben geändert.")).toBeVisible();
    await expect(previewButton).toBeDisabled();
    await expect(
      page.getByText(
        "Du hast Angaben geändert. Prüfe die Erklärung erneut mit ELSTER, um die aktuelle PDF-Vorschau zu sehen.",
      ),
    ).toBeVisible();
    await capturePrMedia(page, "pdf-vorschau-veraltet");
  } finally {
    await page.request.delete(`${path}/entries/${id}`);
  }
});

const fixturePin = "123456";

async function uploadCertificate(page: Page, fixture: string, label: string) {
  await page.locator('input[type="file"]').setInputFiles({
    name: `${fixture}.pfx`,
    mimeType: "application/x-pkcs12",
    buffer: Buffer.from(fixture),
  });
  await page.getByLabel("Bezeichnung (optional)").fill(label);
  await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
  await page.getByRole("button", { name: "Zertifikat speichern" }).click();
  await expect(page.getByRole("row").filter({ hasText: label })).toBeVisible();
}

async function downloadProtocol(page: Page, filename: RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Übertragungsprotokoll (PDF)" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(filename);
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");
}

test("verwaltet Zertifikate und übermittelt eine Erklärung mit und ohne Testmerker", async ({ page }) => {
  await loginWithProfile(page);
  await page.goto("/app/zertifikate");
  await uploadCertificate(page, "fixture-personal", "Mein Zertifikat");
  await uploadCertificate(page, "fixture-test", "ELSTER-Test");
  await expect(page.getByRole("row").filter({ hasText: "Mein Zertifikat" })).toContainText("Persönliches Zertifikat");
  await expect(page.getByRole("row").filter({ hasText: "ELSTER-Test" })).toContainText("Testzertifikat");
  await capturePrMedia(page, "zertifikate");

  await page.goto("/app/erklaerung?jahr=2023");
  await page.getByLabel("Zertifikat", { exact: true }).selectOption({ label: "ELSTER-Test (Test)" });
  await expect(page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ })).toBeDisabled();
  await page.getByRole("button", { name: "Testübermittlung starten …" }).click();
  await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
  await page.getByRole("button", { name: "Test senden" }).click();
  await expect(page.getByText("Letzte Testübermittlung", { exact: true })).toBeVisible();
  await expect(page.getByText(/^ettest[\da-f]+$/)).toBeVisible();
  await capturePrMedia(page, "elster-testuebermittlung");
  await downloadProtocol(page, /^elster-protokoll-2023-sende_test-.+\.pdf$/);

  const testEntries = "/api/v1/years/2023/entries";
  const created = await page.request.post(testEntries, { data: entry });
  expect(created.ok()).toBe(true);
  expect((await page.request.delete(`${testEntries}/${(await created.json()).id}`)).ok()).toBe(true);

  await page.goto("/app/zertifikate");
  await page.getByRole("button", { name: "ELSTER-Test löschen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "ELSTER-Test" })).toHaveCount(0);

  await page.goto("/app/erklaerung?jahr=2024");
  await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();
  await page.getByRole("button", { name: "Verbindlich senden …" }).click();
  await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
  await page.getByRole("alertdialog").getByRole("button", { name: "Verbindlich senden", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Übermittlungsbeleg" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Übermittelt", { exact: true })).toBeVisible();
  await expect(page.getByText("Transferticket", { exact: true })).toBeVisible();
  await expect(page.getByText(/^etsende[\da-f]+$/)).toBeVisible();
  await expect(page.getByText("Telenummer", { exact: true })).toBeVisible();
  await expect(page.getByText("T-4711", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "PDF-Vorschau anzeigen" })).toHaveCount(0);
  await capturePrMedia(page, "elster-uebermittlungsbeleg");
  await downloadProtocol(page, /^elster-protokoll-2024-sende-.+\.pdf$/);

  await page.goto("/app/belege?jahr=2024");
  await expect(page.getByRole("button", { name: "Eintrag erfassen" })).toBeDisabled();
  expect((await page.request.post("/api/v1/years/2024/entries", { data: entry })).status()).toBe(409);
});
