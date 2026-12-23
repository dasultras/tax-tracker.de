import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { acknowledgeEricNotice } from "./eric-notice";

test.skip(process.env.ELSTER_LIVE !== "1", "set ELSTER_LIVE=1");

const jahr = 2025;
const testPin = "123456";

test("übermittelt eine Neuaufnahme ohne Steuernummer mit Testmerker an den ELSTER-Testserver", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);

  const profile = await page.request.put("/api/v1/profile", {
    data: {
      person: { idnr: "86095742719", name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-21" },
      adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
      bufa: "1096",
      bank: { keine: true },
      religion: [{ ab: "1990-01-01", code: "11" }],
      staetten: [],
    },
  });
  expect(profile.ok()).toBe(true);
  const year = await page.request.put(`/api/v1/years/${jahr}`, {
    data: {
      beruf: "Entwicklung",
      antraege: {},
      elstam_freibetrag: false,
      ergaenzend: "keine",
      belege_nachgereicht: false,
      kap: { guenstiger: false, ueberpruefung: false },
      verlust: {
        vortrag_festgestellt: false,
        verzicht_ruecktrag_gesamt: false,
        verzicht_ruecktrag_so22: false,
        verzicht_ruecktrag_so23: false,
      },
    },
  });
  expect(year.ok()).toBe(true);
  const wages = await page.request.post(`/api/v1/years/${jahr}/entries`, {
    data: {
      kind: "lstb",
      titel: "Arbeitgeber",
      herkunft: "nutzer",
      via: "web",
      payload: {
        arbeitgeber_label: "Arbeitgeber",
        steuerklasse: 1,
        brutto_cent: 3_000_000,
        lohnsteuer_cent: 400_000,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 279_000,
        rv_ag_cent: 279_000,
        kv_an_cent: 240_000,
        pv_an_cent: 45_000,
        av_an_cent: 36_000,
      },
    },
  });
  expect(wages.ok()).toBe(true);

  await page.goto("/app/zertifikate");
  await page.locator('input[type="file"]').setInputFiles(process.env.ELSTER_TEST_PFX!);
  await page.getByLabel("Bezeichnung (optional)").fill("ELSTER-Testzertifikat");
  await page.getByLabel("Passwort des Zertifikats").fill(testPin);
  await page.getByRole("button", { name: "Zertifikat speichern" }).click();
  await expect(page.getByRole("row").filter({ hasText: "ELSTER-Testzertifikat" })).toContainText("Testzertifikat");

  await page.goto(`/app/erklaerung?jahr=${jahr}`);
  await page.getByLabel("Zertifikat", { exact: true }).selectOption({ label: "ELSTER-Testzertifikat (Test)" });
  await page.getByRole("button", { name: "Testübermittlung starten …" }).click();
  await page.getByLabel("Passwort des Zertifikats").fill(testPin);
  await page.getByRole("button", { name: "Test senden" }).click();
  await expect(page.getByText("Letzte Testübermittlung", { exact: true })).toBeVisible({ timeout: 60_000 });

  const { testTransmission } = await (await page.request.get(`/api/v1/years/${jahr}/validation`)).json();
  expect(testTransmission).toMatchObject({ mode: "sende_test", ericCode: 0 });
  expect(testTransmission.transferticket).toBeTruthy();
  expect(testTransmission.telenummer).toBeTruthy();
  expect(testTransmission.protokollDocumentId).toBeTruthy();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Übertragungsprotokoll (PDF)" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^elster-protokoll-${jahr}-sende_test-.+\\.pdf$`));
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");
});

test("ruft Testbelege vom ELSTER-Testserver ab und übernimmt sie", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Kim/ }).click();
  await expect(page).toHaveURL("/app");
  await acknowledgeEricNotice(page);
  const saveProfile = async (idnr: string) => {
    const response = await page.request.put("/api/v1/profile", {
      data: {
        person: { idnr, name: "Muster", vorname: "Kim", geburtsdatum: "1985-01-01" },
        adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
        bufa: "1096",
        bank: { keine: true },
        religion: [],
        staetten: [],
      },
    });
    expect(response.ok()).toBe(true);
  };
  const certificate = await page.request.post("/api/v1/certificates", {
    multipart: {
      file: {
        name: "test.pfx",
        mimeType: "application/x-pkcs12",
        buffer: await readFile(process.env.ELSTER_TEST_PFX!),
      },
      pin: testPin,
      label: "ELSTER-Testzertifikat",
    },
  });
  expect(certificate.ok()).toBe(true);
  const zugang = { certificateId: (await certificate.json()).id, pin: testPin };
  expect((await page.request.post("/api/v1/edaten/freischaltung", { data: zugang })).status()).toBe(204);

  // UPSTREAM: the SDK test certificate may read only some of the test IdNrs in the ERiC handbook, chapter 15.6
  await saveProfile("02253417687");
  expect((await page.request.post("/api/v1/years/2024/edaten", { data: zugang })).status()).toBe(422);
  await saveProfile("09952417688");

  await page.goto("/app/belege?jahr=2024");
  const dialog = page.getByRole("dialog");
  async function load() {
    await page.getByRole("button", { name: "Von ELSTER abrufen" }).click();
    await dialog.getByLabel("Passwort des Zertifikats").fill(testPin);
    await dialog.getByRole("button", { name: "Belege abrufen" }).click();
    await expect(dialog.getByRole("heading", { name: "Nicht übernehmbar" })).toBeVisible({ timeout: 60_000 });
  }

  await load();
  const count = await dialog.getByRole("checkbox").count();
  expect(count).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: /übernehmen$/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "ELSTER" })).toHaveCount(count);

  await load();
  await expect(dialog.getByRole("heading", { name: "Nichts Neues zum Übernehmen" })).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
});
