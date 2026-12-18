import { expect, test } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Kim/ }).click();
  await expect(page).toHaveURL("/app");
});

test("sortiert Belege, macht Änderungen rückgängig und prüft das Jahr mit ELSTER", async ({ page }) => {
  await acknowledgeEricNotice(page);
  const path = "/api/v1/years/2024";
  await page.goto("/app?jahr=2024");
  await expect(page.getByRole("link", { name: "Beleg erfassen" })).toHaveAttribute("href", "/app/belege?jahr=2024");
  await capturePrMedia(page, "dashboard-leer");
  const profile = await page.request.put("/api/v1/profile", {
    data: {
      person: { name: "Muster", vorname: "Kim", geburtsdatum: "1990-01-01" },
      adresse: { strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" },
      bufa: "5201",
      bank: { keine: false, iban: "DE89370400440532013000" },
      religion: [],
      staetten: [],
    },
  });
  expect(profile.ok()).toBe(true);
  try {
    const entries = [
      { kind: "n.sonstige", titel: "Bewerbungskosten", payload: { betrag_cent: 100_000, art: "bewerbung" } },
      { kind: "offen", titel: "Monitor", datum: "2024-06-08", payload: { betrag_cent: 32_900 } },
      { kind: "offen", titel: "Tastatur", datum: "2024-04-04", payload: { betrag_cent: 6_950 } },
    ];
    await Promise.all(
      entries.map(async (entry) => {
        const created = await page.request.post(`${path}/entries`, {
          data: { ...entry, herkunft: "nutzer", via: "web" },
        });
        expect(created.ok()).toBe(true);
      }),
    );

    await page.reload();
    const monitor = page.getByRole("heading", { name: /Gehört „Monitor“/ });
    const keyboard = page.getByRole("heading", { name: /Gehört „Tastatur“/ });
    const costs = page.getByRole("region", { name: "Anlage N" });
    const undo = page.getByRole("button", { name: "Rückgängig" });
    const assign = page.getByRole("button", { name: "Als Arbeitsmittel zuordnen" });
    const dismiss = page.getByRole("button", { name: "Nein, privat" });
    await expect(monitor).toBeVisible();
    await expect(page.getByText("1 von 3 Belegen sortiert")).toBeVisible();
    await expect(costs.getByText("1.000,00 €")).toHaveCSS("color", "rgb(34, 11, 30)");
    await expect(costs.getByText(/unter dem Pauschbetrag/)).toBeVisible();
    await capturePrMedia(page, "dashboard-offen");
    async function checkWidth(width: number) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(width);
    }
    await checkWidth(320);
    await capturePrMedia(page, "dashboard-320");
    await checkWidth(375);
    await checkWidth(768);
    const tasks = page.getByRole("region", { name: "Deine Aufgaben" });
    await tasks.getByRole("button", { name: /Tastatur/ }).click();
    await expect(keyboard).toBeVisible();
    await tasks.getByRole("button", { name: /Monitor/ }).click();
    await expect(monitor).toBeVisible();
    await page.getByRole("button", { name: "Später" }).click();
    await expect(keyboard).toBeVisible();
    await page.getByRole("button", { name: "Andere Art" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Titel", { exact: true })).toHaveValue("Tastatur");
    await dialog.getByRole("button", { name: "Schließen" }).click();
    await dismiss.click();
    await expect(page.getByText("Als privat entfernt")).toBeVisible();
    await expect(monitor).toBeVisible();
    await undo.click();
    await expect(keyboard).toBeVisible();
    await expect(page.getByText("2 Belege offen")).toBeVisible();
    await dismiss.click();
    await expect(monitor).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await assign.click();
    await expect(page.getByText("+329,00 € Werbungskosten")).toBeVisible();
    await expect(costs.getByText("1.329,00 €")).toHaveCSS("color", "rgb(30, 107, 78)");
    await expect(costs.getByText(/über dem Pauschbetrag/)).toBeVisible();
    await undo.click();
    await expect(monitor).toBeVisible();
    await expect(costs.getByText("1.000,00 €")).toBeVisible();
    await assign.click();
    await expect(page.getByRole("heading", { name: "Alle Belege sortiert!" })).toBeVisible();
    await expect(costs.getByText("1.329,00 €")).toBeVisible();
    await capturePrMedia(page, "dashboard-sortiert");
    await page.getByRole("button", { name: "Mit ELSTER prüfen" }).click();
    await expect(page.getByRole("heading", { name: "Prüfung bestanden!" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Prüfung bestanden!" }).getByRole("link", { name: "Vorschau & Abgabe" }),
    ).toHaveAttribute("href", "/app/erklaerung?jahr=2024");
    await expect(page).toHaveURL("/app?jahr=2024");
  } finally {
    await page.request.delete(path);
  }
});

test("zeigt verknüpfte Belege und ordnet sie ohne Schnellvorschlag im Dialog zu", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });

  const path = "/api/v1/years/2023";
  const filename = "Kursrechnung.pdf";
  const uploaded = await page.request.post("/api/v1/documents", {
    multipart: {
      file: {
        name: filename,
        mimeType: "application/pdf",
        buffer: Buffer.from(`%PDF-1.7\n${crypto.randomUUID()}\n%%EOF`),
      },
    },
  });
  expect(uploaded.ok()).toBe(true);
  const { document } = await uploaded.json();
  try {
    const created = await page.request.post(`${path}/entries`, {
      data: {
        kind: "offen",
        titel: "Weiterbildungsveranstaltung",
        datum: "2023-03-19",
        herkunft: "beleg",
        via: "web",
        documentId: document.id,
        payload: { betrag_cent: 155_900 },
      },
    });
    expect(created.ok()).toBe(true);
    await page.goto("/app?jahr=2023");
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(320);
    await expect(page.getByRole("button", { name: "Als Arbeitsmittel zuordnen" })).toHaveCount(0);
    const file = page.getByRole("button", { name: filename });
    await file.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTitle(`Vorschau von ${filename}`)).toHaveAttribute("src", /content\?inline=1$/);
    await dialog.getByRole("button", { name: "Schließen" }).click();
    await page.getByRole("button", { name: "Jetzt zuordnen" }).click();
    await dialog.getByLabel("Eintragsart").selectOption("n.fortbildung");
    await dialog.getByRole("button", { name: "Eintrag speichern" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("+1.559,00 € Werbungskosten")).toBeVisible();
    await page.getByRole("button", { name: "Rückgängig" }).click();
    await expect(file).toBeVisible();
    await page.getByRole("button", { name: "Nein, privat" }).click();
    await expect(page.getByRole("heading", { name: "Erfasse deinen ersten Beleg" })).toBeVisible();
    await page.getByRole("button", { name: "Rückgängig" }).click();
    await expect(file).toBeVisible();
    await expect(page).toHaveURL("/app?jahr=2023");
  } finally {
    await page.request.delete(path);
    await page.request.delete(`/api/v1/documents/${document.id}`);
  }
});
