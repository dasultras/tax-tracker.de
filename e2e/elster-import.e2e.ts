import { expect, test } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

const pin = "123456";
const entries = "/api/v1/years/2025/entries";

test("schaltet den Belegabruf frei und übernimmt ausgewählte Belege von ELSTER", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Kim/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);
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

  await page.goto("/app/belege?jahr=2025");
  const dialog = page.getByRole("dialog", { name: "Belege von ELSTER 2025" });
  const openDialog = () => page.getByRole("button", { name: "Von ELSTER abrufen" }).click();
  async function load() {
    await openDialog();
    await dialog.getByLabel("Passwort des Zertifikats").fill(pin);
    await dialog.getByRole("button", { name: "Belege abrufen" }).click();
  }

  await openDialog();
  await expect(dialog.getByRole("link", { name: "ELSTER-Zertifikat" })).toHaveAttribute("href", "/app/zertifikate");
  await dialog.getByRole("button", { name: "Schließen" }).first().click();

  const certificate = await page.request.post("/api/v1/certificates", {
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
  await expect(dialog.getByLabel("Passwort des Zertifikats")).toBeFocused();
  await capturePrMedia(page, "elster-abruf-zugang");
  await dialog.getByLabel("Passwort des Zertifikats").fill("falsch");
  await dialog.getByRole("button", { name: "Belege abrufen" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Passwort des Zertifikats")).toHaveValue("");
  await dialog.getByLabel("Passwort des Zertifikats").fill(pin);
  await dialog.getByRole("button", { name: "Belege abrufen" }).click();
  await expect(dialog.getByRole("heading", { name: "Belegabruf einmalig einschalten" })).toBeFocused();
  await capturePrMedia(page, "elster-abruf-einschalten");
  await dialog.getByRole("button", { name: "Belegabruf einschalten" }).click();
  await expect(dialog.getByRole("heading", { name: "Der Belegabruf ist eingeschaltet" })).toBeFocused();
  await capturePrMedia(page, "elster-abruf-eingeschaltet");
  await dialog.getByRole("button", { name: "Schließen" }).last().click();

  await load();
  await expect(dialog.getByRole("heading", { name: "Was möchtest du übernehmen?" })).toBeFocused();
  await expect(dialog.getByText("Bei 1 Beleg fehlt deine Entscheidung.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "2 Belege übernehmen" })).toBeDisabled();
  await expect(dialog.getByText("Rentenbezugsmitteilung")).toBeVisible();
  await capturePrMedia(page, "elster-abruf-vorschau");
  await dialog.getByRole("radio", { name: /„Lohn aus der Papierbescheinigung“ ersetzen/ }).check();
  await dialog.getByRole("checkbox", { name: /Lohnersatzleistung/ }).uncheck();
  await expect(dialog.getByText("2 von 3 ausgewählt")).toBeVisible();
  await dialog.getByText("Alle Werte, 1 Angabe ohne Übernahme").click();
  await expect(dialog.getByText("Leistungen mit Progressionsvorbehalt")).toBeVisible();
  await capturePrMedia(page, "elster-abruf-auswahl");

  await dialog.getByText("Alle Werte, 1 Angabe ohne Übernahme").click();
  await page.setViewportSize({ width: 375, height: 744 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(375);
  await capturePrMedia(page, "elster-abruf-mobil");
  await page.setViewportSize({ width: 1280, height: 720 });

  await dialog.getByRole("button", { name: "2 Belege übernehmen" }).click();
  await expect(page.getByText("2 Belege übernommen.")).toBeVisible();
  await expect(dialog).toBeHidden();
  const wages = page.getByRole("row").filter({ hasText: "Lohnsteuerbescheinigung" });
  await expect(wages).toContainText("48.600,75 €");
  await expect(wages).toContainText("ELSTER");
  await expect(page.getByRole("row").filter({ hasText: "Kranken- und Pflegeversicherung" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Lohn aus der Papierbescheinigung" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Lohnersatzleistung" })).toHaveCount(0);
  await capturePrMedia(page, "elster-abruf-belegliste");

  await load();
  await expect(dialog.getByRole("heading", { name: "Schon übernommen" })).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(1);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await dialog.getByText("Alle Werte, 1 Angabe ohne Übernahme").click();
  await expect(dialog.getByText("Leistungen mit Progressionsvorbehalt")).toBeVisible();
  await capturePrMedia(page, "elster-abruf-erneut");
  await dialog.getByRole("button", { name: "1 Beleg übernehmen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Lohnersatzleistung" })).toBeVisible();
});
