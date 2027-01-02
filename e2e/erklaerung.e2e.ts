import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { defaultAngaben } from "../packages/shared/src/contracts/tax-year";
import { loginWithNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";
import { saveYear } from "./save-year";

async function loginWithProfile(page: Page, user?: RegExp) {
  await loginWithNotice(page, user);

  const savedProfile = await page.request.get("/api/v1/profile");
  expect(savedProfile.ok()).toBe(true);
  if (!(await savedProfile.json()).profile) {
    const response = await page.request.put("/api/v1/profile", {
      data: {
        person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
        adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
        bufa: "5201",
        bank: { keine: false, iban: "DE89370400440532013000" },
        religion: [],
        staetten: [],
      },
    });
    expect(response.ok()).toBe(true);
  }
}

async function saveBeruf(page: Page, jahr: number, beruf = "Entwicklung") {
  const path = `/api/v1/years/${jahr}`;
  const year = await page.request.get(path);
  const expected = year.status() === 404 ? defaultAngaben : (await year.json()).angaben;
  const response = await page.request.put(path, { data: { ...defaultAngaben, beruf, expected } });
  expect(response.ok()).toBe(true);
}

async function capturePdfPreview(page: Page, name: string) {
  const preview = page.getByRole("region", { name: /^PDF-Vorschau der Steuererklärung/ });
  await preview.scrollIntoViewIfNeeded();
  await preview
    .locator('img[src^="blob:"]')
    .first()
    .evaluate((image: HTMLImageElement) => image.decode());
  if (process.env.CAPTURE_PR_MEDIA !== "1") return;
  // WHY: Keep the rendered page readable at the end of the video.
  await page.waitForTimeout(1500);
  await capturePrMedia(page, name, "viewport");
}

const entry = {
  kind: "n.sonstige",
  titel: "Bewerbungskosten (Vorschau)",
  herkunft: "nutzer",
  via: "web",
  payload: { betrag_cent: 8050, art: "bewerbung" },
};

test("prüft 2026 nach der ausdrücklichen Angabe zu länger gehaltenen Kryptowerten", async ({ page }) => {
  await loginWithProfile(page);
  await page.goto("/app?jahr=2025");
  const amount = page.getByRole("textbox", { name: /Verkäufe nach über 1 Jahr/ });
  await expect(amount).toHaveCount(0);
  await page.goto("/app?jahr=2026");
  await expect(amount).toHaveValue("");
  await page.getByLabel("Beruf", { exact: true }).fill("Entwicklung");
  await saveYear(page);
  const path = "/api/v1/years/2026";
  const created = await page.request.post(`${path}/entries`, {
    data: {
      ...entry,
      kind: "so.veraeusserung",
      titel: "Kryptoverkauf",
      payload: {
        asset: "BTC",
        plattform: "Beispielbörse",
        angeschafft_am: "2026-01-02",
        veraeussert_am: "2026-02-01",
        erloes_cent: 5000,
        anschaffung_cent: 3000,
        wk_cent: 0,
      },
    },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  try {
    await page.goto("/app/erklaerung?jahr=2025");
    await page.getByRole("combobox", { name: "Steuerjahr" }).click();
    await page.getByRole("option", { name: "2026" }).click();
    await expect(page.getByRole("heading", { name: "Erklärung 2026" })).toBeVisible();
    expect((await page.request.post(`${path}/validate`)).status()).toBe(422);
    await page.getByRole("link", { name: "Zu den Jahresangaben" }).click();
    await expect(amount).toBeFocused();
    await expect(amount).toHaveValue("");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capturePrMedia(page, "kryptowerte-2026");
    await amount.fill("0");
    await saveYear(page);
    await page.goto("/app/erklaerung?jahr=2026");
    await page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" }).click();
    await expect(page.getByText("Geprüft", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "PDF-Vorschau anzeigen" })).toBeEnabled();
    await capturePrMedia(page, "erklaerung-2026");
    const pdf = page.waitForResponse((response) => response.url().endsWith(`${path}/preview.pdf`));
    await page.getByRole("button", { name: "PDF-Vorschau anzeigen" }).click();
    expect((await pdf).ok()).toBe(true);
    await capturePdfPreview(page, "pdf-vorschau-2026");
  } finally {
    await page.request.delete(`${path}/entries/${id}`);
    await saveBeruf(page, 2026);
  }
});

test("prüft Anlage N, öffnet die PDF-Vorschau und zeigt Änderungen am Entwurf", async ({ page }) => {
  await loginWithProfile(page);
  const path = "/api/v1/years/2022";
  const created = await page.request.post(`${path}/entries`, { data: entry });
  expect(created.ok()).toBe(true);
  const { id, updatedAt } = await created.json();
  await saveBeruf(page, 2022);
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
    const preview = page.getByRole("region", { name: "PDF-Vorschau der Steuererklärung 2022" });
    await expect(page.getByRole("link", { name: "Herunterladen" })).toBeVisible();
    await capturePdfPreview(page, "pdf-vorschau-inline");

    const paper = preview.locator('img[src^="blob:"]').first();
    const oldUrl = await paper.evaluate((image: HTMLImageElement) => image.src);
    await page.getByRole("button", { name: "Vorschau neu laden" }).click();
    await expect(paper).not.toHaveAttribute("src", oldUrl);
    await paper.evaluate((image: HTMLImageElement) => image.decode());

    const rejection = "Prüfe die Erklärung mit ELSTER und korrigiere die gemeldeten Fehler.";
    await page.route(`**${path}/preview.pdf`, (route) =>
      route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ message: rejection }) }),
    );
    await page.getByRole("button", { name: "Vorschau neu laden" }).click();
    await expect(page.getByRole("alert").filter({ hasText: rejection })).toBeVisible();
    await expect(preview).toHaveCount(0);
    await page.unroute(`**${path}/preview.pdf`);

    const updated = await page.request.put(`${path}/entries/${id}`, {
      headers: { "x-expected-updated-at": updatedAt },
      data: {
        ...entry,
        payload: { ...entry.payload, betrag_cent: 13_000 },
      },
    });
    expect(updated.ok()).toBe(true);
    await page.reload();
    await expect(page.getByText("Entwurf", { exact: true })).toBeVisible();
    await expect(page.getByText("Die letzte ELSTER-Prüfung ist nicht mehr aktuell.")).toBeVisible();
    await expect(previewButton).toBeDisabled();
    await expect(
      page.getByText("Prüfe die Erklärung erneut mit ELSTER, um die aktuelle PDF-Vorschau zu sehen."),
    ).toBeVisible();
    await capturePrMedia(page, "pdf-vorschau-veraltet");
  } finally {
    await page.request.delete(`${path}/entries/${id}`);
  }
});

async function recheckResponse(page: Page): Promise<string[]> {
  const response = await page.waitForResponse(
    (candidate) => candidate.request().method() === "POST" && candidate.url().endsWith("/api/v1/years/2025/validate"),
  );
  const { submission } = await response.json();
  return submission.meldungen.flatMap(({ fehlerId }: { fehlerId?: string }) =>
    fehlerId?.startsWith("mock") ? [fehlerId] : [],
  );
}

test("zeigt ELSTER-Fehler mit Feldnamen und direkt am Feld in Profil und Jahresangaben", async ({ page }) => {
  await loginWithProfile(page);
  const path = "/api/v1/years/2025";
  const { profile } = await (await page.request.get("/api/v1/profile")).json();
  const created = await page.request.post(`${path}/entries`, { data: entry });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const { angaben } = await (await page.request.get(path)).json();
  try {
    const withTitle = {
      ...profile,
      adressen: [
        { ...profile.adressen[0], id: "old", bis: "2024-12-31" },
        { ...profile.adressen[0], strasse: "Mockfehler" },
      ],
      person: { ...profile.person, titel: "Mockfehler" },
    };
    expect((await page.request.put("/api/v1/profile", { data: withTitle })).ok()).toBe(true);
    expect((await page.request.put(path, { data: { ...angaben, beruf: "Mockfehler", expected: angaben } })).ok()).toBe(
      true,
    );

    await page.goto("/app/erklaerung?jahr=2025");
    await page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" }).click();
    const titleMessage = "ELSTER meldet einen Fehler zu „Titel“ (mockTitel) in Zeile 5.";
    const jobMessage = "ELSTER meldet einen Fehler zu „Beruf“ (mockBeruf) in Zeile 11.";
    await expect(page.getByText(titleMessage)).toBeVisible();
    await expect(page.getByText(jobMessage)).toBeVisible();
    await expect(page.getByText("Rohtext")).toHaveCount(0);
    await capturePrMedia(page, "elster-fehler-mit-feldname");

    await page.getByRole("link", { name: "Zum Profil" }).first().click();
    await expect(page).toHaveURL("/app/profil?jahr=2025&feld=person.titel");
    const title = page.getByLabel(/^Titel/);
    await expect(title).toBeFocused();
    await expect(title).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").filter({ hasText: titleMessage })).toBeVisible();
    const summary = page.getByRole("region", { name: "Fehler aus der letzten Prüfung" });
    await expect(summary.getByRole("listitem")).toHaveText(["Titel", "Straße"]);
    await capturePrMedia(page, "elster-fehler-am-profilfeld");
    await title.fill("Dr.");
    await expect(page.getByRole("alert").filter({ hasText: titleMessage })).toHaveCount(0);
    await expect(summary.getByRole("listitem")).toHaveText(["Straße"]);
    await page.goto("/app/profil?jahr=2025&feld=religion");
    await expect(summary).toBeFocused();
    await expect(page.getByRole("button", { name: "Religionszugehörigkeit hinzufügen" })).toBeVisible();
    await page.goto("/app/profil?jahr=2025&feld=adresse.strasse");
    await expect(page.getByRole("region", { name: "Anschrift" })).toBeFocused();
    await page.goto("/app/erklaerung?jahr=2025");
    await page.getByRole("link", { name: "Zum Profil" }).last().click();
    await expect(page).toHaveURL("/app/profil?jahr=2025&feld=adressen.1.strasse");
    const street = page.locator('[name="adressen.1.strasse"]');
    await expect(street).toBeFocused();
    await capturePrMedia(page, "elster-adressfehler");
    await street.fill("Musterstraße");
    await title.fill("Dr.");
    const profileRecheck = recheckResponse(page);
    await page.getByRole("button", { name: "Speichern", exact: true }).click();
    expect(await profileRecheck).toEqual(["mockBeruf"]);
    await expect(summary).toHaveCount(0);
    await expect(title).toHaveAttribute("aria-invalid", "false");

    await page.goto("/app/erklaerung?jahr=2025");
    await page.getByRole("link", { name: "Zu den Jahresangaben" }).click();
    await expect(page).toHaveURL("/app?jahr=2025&feld=beruf");
    const job = page.getByLabel("Beruf", { exact: true });
    await expect(job).toBeFocused();
    await expect(job).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").filter({ hasText: jobMessage })).toBeVisible();
    await capturePrMedia(page, "elster-fehler-an-jahresangabe");
    await job.fill("Entwickler");
    const yearRecheck = recheckResponse(page);
    await saveYear(page);
    expect(await yearRecheck).toEqual([]);
    await expect(job).toHaveAttribute("aria-invalid", "false");

    await page.goto("/app?jahr=2025&feld=kap.sparer_pb_nicht_erklaert_cent");
    await expect(page.getByRole("textbox", { name: /^Pauschbetrag für übrige Erträge/ })).toBeFocused();
  } finally {
    await page.request.put("/api/v1/profile", { data: profile });
    const { angaben: expected } = await (await page.request.get(path)).json();
    expect((await page.request.put(path, { data: { ...angaben, expected } })).ok()).toBe(true);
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

async function saveCertificate(page: Page) {
  const file = { name: "personal.pfx", mimeType: "application/x-pkcs12", buffer: Buffer.from("fixture-personal") };
  const response = await page.request.post("/api/v1/certificates", {
    multipart: { file, pin: fixturePin, label: "Mein Zertifikat" },
  });
  expect(response.status()).toBe(201);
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
  await uploadCertificate(page, "fixture-test", "ELSTER-Test");
  await expect(page.getByLabel("Passwort des Zertifikats")).toBeVisible();
  await uploadCertificate(page, "fixture-personal", "Mein Zertifikat");
  await expect(page.getByLabel("Passwort des Zertifikats")).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Weiteres Zertifikat hinzufügen" })).toBeVisible();
  await page.getByRole("button", { name: "Weiteres Zertifikat hinzufügen" }).click();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByLabel("Passwort des Zertifikats")).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Mein Zertifikat" })).toContainText("Persönliches Zertifikat");
  await expect(page.getByRole("row").filter({ hasText: "ELSTER-Test" })).toContainText("Testzertifikat");
  await capturePrMedia(page, "zertifikate");

  await saveBeruf(page, 2023);
  await page.goto("/app/erklaerung?jahr=2023");
  await page.getByLabel("Zertifikat", { exact: true }).selectOption({ label: "ELSTER-Test (Test)" });
  await expect(page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ })).toBeDisabled();
  await page.getByRole("button", { name: "Testübermittlung starten …" }).click();
  await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
  const addedInOtherTab = await page.request.post("/api/v1/years/2023/entries", { data: entry });
  expect(addedInOtherTab.ok()).toBe(true);
  try {
    await page.getByRole("button", { name: "Test senden" }).click();
    await expect(
      page.getByText("Die Angaben wurden geändert. Prüfe die aktuelle Erklärung vor der Übermittlung."),
    ).toBeVisible();
    await capturePrMedia(page, "elster-uebermittlung-veraltet");
  } finally {
    await page.request.delete(`/api/v1/years/2023/entries/${(await addedInOtherTab.json()).id}`);
  }
  await page.reload();
  await page.getByLabel("Zertifikat", { exact: true }).selectOption({ label: "ELSTER-Test (Test)" });
  await page.getByRole("button", { name: "Testübermittlung starten …" }).click();
  await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
  const testRequest = page.waitForRequest("**/api/v1/years/2023/submit");
  await page.getByRole("button", { name: "Test senden" }).click();
  const card = page.getByRole("region", { name: "An ELSTER übermitteln" });
  const testResult = card.getByText("Testübermittlung erfolgreich. Noch nicht abgegeben.", { exact: true });
  await expect(testResult).toBeVisible();
  const request = await testRequest;
  const otherTab = await page.request.post(request.url(), { data: request.postDataJSON() });
  expect(otherTab.ok()).toBe(true);
  await page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" }).click();
  await expect(card).toContainText((await otherTab.json()).submission.transferticket);
  await page.reload();
  await expect(testResult).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await expect(page.getByText(/^ettest[\da-f]+$/)).toBeVisible();
  const assessmentNotice = page.getByText(/Bescheid in Mein ELSTER/);
  await expect(assessmentNotice).toHaveCount(0);
  if (process.env.CAPTURE_PR_MEDIA === "1") await page.waitForTimeout(2000);
  await capturePrMedia(page, "elster-testuebermittlung", "viewport");
  await downloadProtocol(page, /^elster-protokoll-2023-sende_test-.+\.pdf$/);

  await page.goto("/app/belege?jahr=2023");
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const picker = page.getByRole("dialog");
  await expect(picker.getByLabel("Eintragsart")).toBeVisible();
  await expect(picker.getByText(/elster-protokoll/i)).toHaveCount(0);

  const testEntries = "/api/v1/years/2023/entries";
  const created = await page.request.post(testEntries, { data: entry });
  expect(created.ok()).toBe(true);
  await page.goto("/app/erklaerung?jahr=2023");
  await expect(card).toContainText("Testübermittlung für einen früheren Stand. Noch nicht abgegeben.");
  await expect(testResult).toHaveCount(0);
  await page.getByLabel("Zertifikat", { exact: true }).selectOption({ label: "Mein Zertifikat" });
  await expect(page.getByRole("button", { name: "Testübermittlung starten …" })).toBeEnabled();
  await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();
  await expect(page.getByRole("button", { name: "Verbindlich senden …" })).toBeDisabled();
  await expect(
    page.getByText("Prüfe die Erklärung erneut mit ELSTER, bevor du sie verbindlich sendest."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" }).click();
  await expect(page.getByRole("button", { name: "Verbindlich senden …" })).toBeEnabled();
  expect((await page.request.delete(`${testEntries}/${(await created.json()).id}`)).ok()).toBe(true);

  await page.goto("/app/zertifikate");
  await page.getByRole("button", { name: "ELSTER-Test löschen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(page.getByRole("row", { includeHidden: true }).filter({ hasText: "ELSTER-Test" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Weiteres Zertifikat hinzufügen" })).toBeVisible();
  await capturePrMedia(page, "zertifikate-active");

  const receipt = await page.context().newPage();
  await receipt.setContent(
    "<article style='width:320px;padding:24px'><h2>Copyshop Musterstadt</h2><p>08.01.2024</p><p>Bewerbungsmappen</p><hr><strong>Gesamt 80,50 €</strong></article>",
  );
  const buffer = await receipt.getByRole("article").screenshot();
  await receipt.close();
  const file = await page.request.post("/api/v1/documents", {
    multipart: {
      klasse: "B",
      file: { name: "Bewerbung.png", mimeType: "image/png", buffer },
    },
  });
  expect(file.ok()).toBe(true);
  const { document } = await file.json();
  expect(
    (
      await page.request.post("/api/v1/years/2024/entries", {
        data: { ...entry, datum: "2024-01-08", documentId: document.id, herkunft: "beleg" },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post("/api/v1/kalender/regeln", {
        data: { art: "homeoffice", wochentage: [1], alle_n_wochen: 1, ab: "2024-01-08", bis: "2024-01-08" },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post("/api/v1/kalender/ausnahmen", {
        data: { art: "urlaub", ab: "2024-01-08", bis: "2024-01-08" },
      })
    ).ok(),
  ).toBe(true);
  await saveBeruf(page, 2024);
  await page.goto("/app/erklaerung?jahr=2024");
  await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();
  async function send() {
    await page.getByRole("button", { name: "Verbindlich senden …" }).click();
    await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
    await page.getByRole("alertdialog").getByRole("button", { name: "Verbindlich senden", exact: true }).click();
  }
  const submit = "**/api/v1/years/2024/submit";
  const rejected = "Die Übermittlung ist auf diesem Server noch nicht eingerichtet.";
  await page.route(submit, (route) => route.fulfill({ status: 503, json: { message: rejected } }), { times: 1 });
  await send();
  await expect(page.getByText(rejected)).toBeVisible();

  const submission = {
    mode: "sende",
    valid: false,
    createdAt: new Date().toISOString(),
    transferticket: "etrejected01",
    meldungen: [],
  };
  await page.route(submit, (route) => route.fulfill({ json: { valid: false, submission } }), { times: 1 });
  await send();
  await expect(page.getByText("etrejected01")).toBeVisible();
  await expect(assessmentNotice).toHaveCount(0);

  const unconfirmed = page.getByText("Die App hat keine Bestätigung erhalten. Prüfe den Übermittlungsstatus.");
  await page.route(submit, (route) => route.fulfill({ status: 500, body: "Internal Server Error" }), { times: 1 });
  await send();
  await expect(unconfirmed).toBeVisible();
  await expect(assessmentNotice).toHaveCount(0);
  await page.reload();
  await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();

  await page.route(
    submit,
    async (route) => {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await send();
  await expect(unconfirmed).toBeVisible();
  await capturePrMedia(page, "elster-verbindungsabbruch");
  const submissionReceipt = page.getByRole("region", { name: "Übermittlungsbeleg" });
  await expect(submissionReceipt.getByRole("heading", { name: "Erklärung 2024 an ELSTER übermittelt" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Übermittelt", { exact: true })).toBeVisible();
  await expect(page.getByText("Transferticket", { exact: true })).toBeVisible();
  await expect(page.getByText(/^etsende[\da-f]+$/)).toBeVisible();
  await expect(page.getByText("Telenummer", { exact: true })).toBeVisible();
  await expect(page.getByText("T-4711", { exact: true })).toBeVisible();
  await expect(assessmentNotice).toContainText(/E-Mail.*dauerhaft Papierpost beantragen/);
  await expect(assessmentNotice).not.toContainText("ab 2027");
  const help = assessmentNotice.getByRole("link", { name: "ELSTER-Hilfe" });
  await expect(help).toBeVisible();
  await expect(help).toHaveAttribute("href", "https://www.elster.de/eportal/helpGlobal?themaGlobal=help_diva");
  await expect(help).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByRole("button", { name: "PDF-Vorschau anzeigen" })).toHaveCount(0);
  if (process.env.CAPTURE_PR_MEDIA === "1") {
    await submissionReceipt.scrollIntoViewIfNeeded();
    await capturePrMedia(page, "elster-uebermittlungsbeleg", "viewport");
    await page.waitForTimeout(2000);
    await page.setViewportSize({ width: 320, height: 640 });
    await submissionReceipt.evaluate((element) => element.scrollIntoView({ behavior: "instant" }));
    await capturePrMedia(page, "elster-uebermittlungsbeleg-320", "viewport");
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await downloadProtocol(page, /^elster-protokoll-2024-sende-.+\.pdf$/);

  await page.goto("/app/belege?jahr=2024");
  await expect(page.getByRole("button", { name: "Eintrag erfassen" })).toBeDisabled();
  expect((await page.request.post("/api/v1/years/2024/entries", { data: entry })).status()).toBe(409);
  await page.getByRole("button", { name: entry.titel + " ansehen" }).click();
  const inspector = page.getByRole("dialog");
  await expect(inspector.getByText("Schreibgeschützt")).toBeVisible();
  await expect(inspector.getByLabel("Titel", { exact: true })).toBeDisabled();
  await expect(inspector.locator("input:enabled, select:enabled")).toHaveCount(0);
  await expect(inspector.getByRole("button", { name: /^(Weiter|Fertig|Trennen|Verwerfen)\b/ })).toHaveCount(0);
  await expect(inspector.getByAltText("Vorschau von Bewerbung.png")).toHaveJSProperty("complete", true);
  await expect(inspector.getByLabel("Titel", { exact: true })).toHaveCSS("opacity", "1");
  await expect(inspector.getByLabel("Eintragsart")).toHaveCSS("appearance", "none");
  await expect(inspector.getByText("optional", { exact: true }).first()).toBeHidden();
  await capturePrMedia(page, "belege-readonly-inspector");
  const download = page.waitForEvent("download");
  await inspector.getByRole("link", { name: "Bewerbung.png herunterladen" }).click();
  expect(await readFile(await (await download).path())).toEqual(buffer);
  await inspector.press("Control+Enter");
  await expect(inspector).toBeVisible();
  await page.goto("/app/kalender?jahr=2024");
  await Promise.all(
    ["Hinzufügen", "Regel hinzufügen", "Regel beenden", "Regel entfernen", "Ausnahme entfernen"].map((name) =>
      expect(page.getByRole("button", { name, exact: true })).toBeDisabled(),
    ),
  );
  await page.getByRole("button", { name: /^08\.01\.2024:/ }).click();
  await expect(page.getByRole("link", { name: /Bewerbungskosten/ })).toBeVisible();
  await expect(page.getByText("Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt.")).toBeVisible();
  const day = page.getByRole("dialog");
  await expect(day).toContainText("Urlaub (Ausnahme)");
  await expect(day.getByRole("button")).toHaveCount(0);
  await capturePrMedia(page, "kalender-readonly");
  await page.goto("/app/kalender?jahr=2025");
  await expect(page.getByRole("button", { name: "Hinzufügen", exact: true })).toBeEnabled();
  await expect(page.getByRole("listitem").filter({ hasText: "08.01.2024" })).toHaveCount(0);
});

test("zeigt vor dem Senden die Zusammenfassung und verlangt einen Beruf", async ({ page }) => {
  await loginWithProfile(page, /^Robin/);
  const jahr = 2024;
  const examples = [
    entry,
    { ...entry, kind: "offen", titel: "Unklare Rechnung", payload: { betrag_cent: 4999 } },
    {
      ...entry,
      kind: "lstb",
      titel: "Lohnsteuerbescheinigung",
      payload: {
        arbeitgeber_label: "Beispielwerk GmbH",
        steuerklasse: 1,
        brutto_cent: 4_860_075,
        lohnsteuer_cent: 721_400,
        soli_cent: 0,
        kist_cent: 0,
        rv_an_cent: 0,
        rv_ag_cent: 0,
        kv_an_cent: 0,
        pv_an_cent: 0,
        av_an_cent: 0,
      },
    },
    {
      ...entry,
      kind: "kap.ohne_abzug",
      titel: "Zinsen",
      payload: { quelle_label: "Broker", inland: false, ertraege_cent: 12_300 },
    },
    {
      ...entry,
      kind: "so.veraeusserung",
      titel: "BTC Verkauf",
      payload: {
        asset: "BTC",
        plattform: "Börse",
        angeschafft_am: `${jahr}-01-10`,
        veraeussert_am: `${jahr}-06-10`,
        erloes_cent: 250_000,
        anschaffung_cent: 100_000,
        wk_cent: 0,
      },
    },
  ];
  const created = await Promise.all(
    examples.map((data) => page.request.post(`/api/v1/years/${jahr}/entries`, { data })),
  );
  expect(created.map((response) => response.status())).toEqual(examples.map(() => 200));
  await saveCertificate(page);

  await page.goto(`/app/erklaerung?jahr=${jahr}`);
  const start = page.getByRole("button", { name: "Verbindlich senden …" });
  await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();
  await expect(start).toBeDisabled();
  const missing = page.getByRole("listitem").filter({ hasText: "Ergänze deinen Beruf in den Jahresangaben." });
  await capturePrMedia(page, "beruf-fehlt");
  await missing.getByRole("link", { name: "Zu den Jahresangaben" }).click();
  const job = page.getByLabel("Beruf", { exact: true });
  await expect(job).toBeFocused();
  await job.fill("Entwicklung");
  await saveYear(page);

  await page.goto(`/app/erklaerung?jahr=${jahr}`);
  const dialog = page.getByRole("alertdialog");
  const cancel = dialog.getByRole("button", { name: "Abbrechen" });
  async function openWithKeyboard() {
    await page.getByRole("radio", { name: /^Testübermittlung/ }).check();
    await page.getByRole("button", { name: "Testübermittlung starten …" }).click();
    await expect(dialog).toContainText("nur als Test");
    await expect(dialog).not.toContainText("Bescheiddaten");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();
    await start.focus();
    await page.keyboard.press("Enter");
    await expect(cancel).toBeFocused();
    await expect(dialog).toContainText(
      "Du forderst auch die elektronischen Bescheiddaten an, die den Bescheid selbst nicht ersetzen.",
    );
  }
  await openWithKeyboard();
  await expect(dialog.getByRole("term")).toHaveText([
    "Finanzamt",
    "Name",
    "Bruttoarbeitslohn",
    "Werbungskosten",
    "Kapitalerträge",
    "Krypto-Verkäufe",
  ]);
  await expect(dialog.getByRole("definition")).toHaveText([
    "Finanzamt der Vorschau-Fixture",
    "Alex Muster",
    "48.600,75 €",
    "80,50 €",
    "123,00 €",
    "1.500,00 €",
  ]);
  await expect(dialog.getByText("1 Eintrag ohne Zuordnung geht nicht mit")).toBeVisible();
  await capturePrMedia(page, "abgabe-dialog-desktop");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.setViewportSize({ width: 320, height: 568 });
  await openWithKeyboard();
  await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
  const box = await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(box!.y + box!.height).toBeLessThanOrEqual(568);
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await capturePrMedia(page, "abgabe-dialog-320");
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByLabel("Passwort des Zertifikats")).toBeFocused();
  await page.keyboard.type(fixturePin);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const confirm = dialog.getByRole("button", { name: "Verbindlich senden", exact: true });
  await expect(confirm).toBeFocused();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("klärt eine abgebrochene Übermittlung mit beiden Auswegen", async ({ page }) => {
  await loginWithProfile(page, /^Robin/);
  await saveCertificate(page);
  const entries = "/api/v1/years/2023/entries";
  const created = await page.request.post(entries, { data: entry });
  expect(created.ok()).toBe(true);
  await saveBeruf(page, 2023, "Mockabbruch");

  async function send() {
    await page.goto("/app/erklaerung?jahr=2023");
    await page.getByRole("radio", { name: /Verbindlich an ELSTER senden/ }).check();
    await page.getByRole("button", { name: "Verbindlich senden …" }).click();
    await page.getByLabel("Passwort des Zertifikats").fill(fixturePin);
    await page.getByRole("alertdialog").getByRole("button", { name: "Verbindlich senden", exact: true }).click();
  }
  const question = page.getByRole("region", { name: "Ist deine Erklärung angekommen?" });
  const dialog = page.getByRole("alertdialog");

  await send();
  await expect(question).toBeVisible();
  await expect(page.getByText(/Bescheid in Mein ELSTER/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "An ELSTER übermitteln" })).toHaveCount(0);
  await capturePrMedia(page, "uebermittlung-unklar");

  await page.goto("/app/belege?jahr=2023");
  page.once("dialog", (confirmation) => confirmation.accept());
  await page.getByRole("button", { name: `${entry.titel} löschen` }).click();
  await expect(page.getByText(/^Der Ausgang der Übermittlung ist unklar\./)).toBeVisible();
  await expect(page.getByText("inzwischen übermittelt")).toHaveCount(0);

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/app/erklaerung?jahr=2023");
  await question.getByRole("button", { name: "Nicht angekommen" }).click();
  await expect(dialog).toContainText("gibst du sie damit doppelt ab");
  await expect(dialog.getByRole("button", { name: "Ja, Jahr freigeben" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(320);
  await capturePrMedia(page, "nicht-angekommen-320");
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Nicht angekommen" }).click();
  await dialog.getByRole("button", { name: "Ja, Jahr freigeben" }).click();
  await expect(page.getByRole("region", { name: "An ELSTER übermitteln" })).toBeVisible();
  await expect(question).toHaveCount(0);
  await page.reload();
  const attempt = page.getByText(/^Der Versuch vom /);
  await expect(attempt).toHaveText(
    /Versuch vom \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2} Uhr.+laut Finanzamt nicht angekommen.+[a-f0-9]{32}/,
  );
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(320);
  await attempt.evaluate((line) => line.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(attempt).toBeInViewport({ ratio: 1 });
  await capturePrMedia(page, "freigegeben-320");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(attempt).toBeVisible();
  await capturePrMedia(page, "freigegeben");
  expect((await page.request.post(entries, { data: entry })).ok()).toBe(true);

  await send();
  await question.getByRole("button", { name: "Angekommen", exact: true }).click();
  await capturePrMedia(page, "angekommen");
  await dialog.getByRole("button", { name: "Ja, ist angekommen" }).click();
  const receipt = page.getByRole("region", { name: "Übermittlungsbeleg" });
  await expect(receipt).toContainText("Du hast den Eingang bestätigt");
  await expect(receipt).toContainText("kein Transferticket und kein Übertragungsprotokoll");
  await expect(attempt).toBeVisible();
  await expect(receipt.getByRole("link", { name: /Übertragungsprotokoll/ })).toHaveCount(0);
  await expect(receipt.getByRole("link", { name: /ELSTER-Hilfe/ })).toBeVisible();
  await expect(page.getByText("Übermittelt", { exact: true })).toBeVisible();
  await expect(page.getByText("Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt.")).toBeVisible();
  await page.reload();
  await expect(receipt).toContainText("Du hast den Eingang bestätigt");
  await capturePrMedia(page, "angekommen-beleg");
  expect((await page.request.post(entries, { data: entry })).status()).toBe(409);
});
