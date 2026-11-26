import { expect, test } from "@playwright/test";

test("prüft Anlage N, öffnet die PDF-Vorschau und zeigt Änderungen am Entwurf", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");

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

  const path = "/api/v1/years/2022";
  const entry = {
    kind: "n.sonstige",
    titel: "Bewerbungskosten (Vorschau)",
    herkunft: "nutzer",
    via: "web",
    payload: { betrag_cent: 8050, art: "bewerbung" },
  };
  const created = await page.request.post(`${path}/entries`, { data: entry });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  try {
    await page.goto("/app/erklaerung");
    await page.getByRole("navigation", { name: "Steuerjahr" }).getByRole("link", { name: "2022" }).click();
    await expect(page).toHaveURL("/app/erklaerung?jahr=2022");
    await expect(page.getByRole("heading", { name: "Anlage N" })).toBeVisible();
    await expect(page.getByText("Entwurf", { exact: true })).toBeVisible();
    await expect(page.getByText("1.200,00 €")).toBeVisible();
    await page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" }).click();
    await expect(page.getByText("Geprüft", { exact: true })).toBeVisible();

    const pdfRequest = page.waitForResponse((response) => response.url().endsWith(`${path}/preview.pdf`));
    await page.getByRole("button", { name: "PDF-Vorschau anzeigen" }).click();
    const pdf = await pdfRequest;
    expect(pdf.ok()).toBe(true);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    await expect(page.locator('iframe[title="PDF-Vorschau der Steuererklärung 2022"]')).toBeVisible();
    await expect(page.getByRole("link", { name: "Herunterladen" })).toBeVisible();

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
  } finally {
    await page.request.delete(`${path}/entries/${id}`);
  }
});
