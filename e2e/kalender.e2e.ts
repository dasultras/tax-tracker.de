import { expect, test, type Page } from "@playwright/test";
import { loginWithNotice as signIn } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

async function clearKalender(page: Page) {
  const response = await page.request.get("/api/v1/kalender/2025");
  const { regeln, ausnahmen } = (await response.json()) as { regeln: { id: string }[]; ausnahmen: { id: string }[] };
  await Promise.all([
    ...regeln.map(({ id }) => page.request.delete(`/api/v1/kalender/regeln/${id}`)),
    ...ausnahmen.map(({ id }) => page.request.delete(`/api/v1/kalender/ausnahmen/${id}`)),
  ]);
}

test("steuert das Hinzufügen-Menü per Tastatur und gibt den Fokus nach jedem Dialog zurück", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/kalender?jahr=2025");
  const trigger = page.getByRole("button", { name: "Hinzufügen", exact: true });

  async function openAndClose(name: string) {
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name });
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(dialog.locator(":focus")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  }

  await trigger.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: /^Ausnahme/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: /^Regel/ })).toBeFocused();
  await capturePrMedia(page, "kalender-hinzufuegen");
  await openAndClose("Regel hinzufügen");

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: /^Ausnahme/ })).toBeFocused();
  await openAndClose("Ausnahme eintragen");

  await page.keyboard.press("Space");
  await expect(page.getByRole("menuitem", { name: /^Ausnahme/ })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: /^Beleg/ })).toBeFocused();
  await openAndClose("Beleg erfassen");
});

test("leitet Fahrtage aus Regeln, Feiertagen und Ausnahmen ab", async ({ page }) => {
  await signIn(page);
  const draft = {
    person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
    adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
    bufa: "5201",
    bank: { keine: false, iban: "DE89370400440532013000" },
    religion: [],
    staetten: [
      { id: "werk", label: "Nordbau AG", strasse: "Werkstraße 1", plz: "46535", ort: "Dinslaken", von: "2025-01-01" },
    ],
  };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  await clearKalender(page);
  await page.goto("/app/kalender?jahr=2025");

  const days = (label: string, count: number) =>
    expect(page.getByRole("listitem").filter({ hasText: new RegExp(`^${label}\\s*\\d+$`) })).toHaveText(
      new RegExp(`^${label}\\s*${count}$`),
    );
  await expect(page.getByRole("button", { name: "01.01.2025: Neujahr" })).toBeVisible();

  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Regel/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Regel speichern" }).click();
  await expect(dialog.getByText("Wähl mindestens einen Wochentag.")).toBeVisible();
  await dialog.getByText("Mo", { exact: true }).click();
  await dialog.getByText("Di", { exact: true }).click();
  await dialog.getByText("Do", { exact: true }).click();
  await Promise.all(["Mo", "Di", "Do"].map((day) => expect(dialog.getByLabel(day, { exact: true })).toBeChecked()));
  await dialog.getByRole("button", { name: "Regel speichern" }).click();
  await expect(dialog).toBeHidden();
  await days("Fahrt · Nordbau AG", 13);
  await expect(page.getByRole("listitem").filter({ hasText: /^Krank/ })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Mo, Di, Do jede Woche · ab 01.01.2025" })).toBeVisible();

  await page.getByRole("button", { name: "06.01.2025: Fahrt zu Nordbau AG" }).click();
  await page.getByRole("button", { name: "Krank", exact: true }).click();
  await expect(page.getByRole("button", { name: "06.01.2025: Krank (Ausnahme)" })).toBeVisible();
  await days("Fahrt · Nordbau AG", 12);

  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Ausnahme/ }).click();
  await dialog.getByLabel("Art").selectOption("urlaub");
  await dialog.getByLabel("Von").fill("2025-01-13");
  await dialog.getByLabel("Bis").fill("2025-01-17");
  await dialog.getByRole("button", { name: "Ausnahme speichern" }).click();
  await expect(dialog).toBeHidden();
  await days("Fahrt · Nordbau AG", 9);
  await days("Urlaub", 5);
  await capturePrMedia(page, "kalender-monat");

  await page.getByRole("button", { name: "06.01.2025: Krank (Ausnahme)" }).click();
  await page.getByRole("button", { name: "Homeoffice", exact: true }).click();
  await expect(page.getByRole("button", { name: "06.01.2025: Homeoffice (Ausnahme)" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: /^Krank · / })).toHaveCount(0);
  await page.getByRole("button", { name: "06.01.2025: Homeoffice (Ausnahme)" }).click();
  await page.getByRole("button", { name: "Ausnahme am 06.01.2025 entfernen" }).click();
  await expect(page.getByRole("button", { name: "06.01.2025: Fahrt zu Nordbau AG" })).toBeVisible();

  await page.getByRole("button", { name: "Jahr", exact: true }).click();
  await expect(page.getByRole("button", { name: "19.06.2025: Fronleichnam" })).toBeVisible();
  await days("Fahrt · Nordbau AG", 147);
  await capturePrMedia(page, "kalender-jahr");

  await page.getByRole("button", { name: "Regel beenden" }).click();
  await dialog.getByLabel("Letzter Tag").fill("2025-01-23");
  await dialog.getByRole("button", { name: "Regel beenden" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Mo, Di, Do jede Woche · 01.01.2025 – 23.01.2025" }),
  ).toBeVisible();
  await days("Fahrt · Nordbau AG", 7);

  await clearKalender(page);
  expect((await page.request.put("/api/v1/profile", { data: { ...draft, staetten: [] } })).ok()).toBe(true);
});

test("legt einen Homeoffice-Eintrag für 2022 ohne Tagesfelder an", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/belege?jahr=2022");
  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Eintragsart").selectOption("n.homeoffice");
  await dialog.getByLabel("Titel", { exact: true }).fill("Homeoffice 2022");
  await dialog.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(dialog).toBeHidden();
  const response = await page.request.get("/api/v1/years/2022/entries?kind=n.homeoffice");
  const entries = (await response.json()) as { id: string; titel: string; payload: object }[];
  const created = entries.find(({ titel }) => titel === "Homeoffice 2022");
  expect(created?.payload).toEqual({});
  expect((await page.request.delete(`/api/v1/years/2022/entries/${created!.id}`)).ok()).toBe(true);
});

test("erfasst Belege am Kalendertag und zeigt sie dort", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" });
  });
  await signIn(page);
  await page.goto("/app/kalender?jahr=2025");

  await page.getByRole("button", { name: /^08\.01\.2025: / }).click();
  await page.getByRole("button", { name: "Beleg erfassen …" }).click();
  const dialog = page.getByRole("dialog", { name: "Beleg erfassen" });
  await expect(dialog.getByLabel("Datum")).toHaveValue("2025-01-08");
  await dialog.getByLabel("Eintragsart").selectOption("n.berufsverband");
  await dialog.getByLabel("Titel", { exact: true }).fill("Kalenderbeitrag Verband");
  const confirmation = page.waitForEvent("dialog");
  await Promise.all([dialog.press("Escape"), confirmation.then((prompt) => prompt.dismiss())]);
  expect((await confirmation).type()).toBe("confirm");
  await expect(dialog.getByLabel("Titel", { exact: true })).toHaveValue("Kalenderbeitrag Verband");
  await dialog.getByLabel("Beitrag (€)", { exact: true }).fill("120,00");
  const save = dialog.getByRole("button", { name: "Eintrag speichern", exact: true });
  await expect(save.locator("kbd .lucide-command")).toBeVisible();
  await expect(save.locator("kbd .lucide-corner-down-left")).toBeVisible();
  await expect(save).toHaveAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");
  await capturePrMedia(page, "kalender-beleg-speichern", "viewport");
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && /\/api\/v1\/years\/2025\/entries\/?$/.test(response.url()),
  );
  await dialog.getByLabel("Beitrag (€)", { exact: true }).press("Meta+Enter");
  const { id } = (await (await saved).json()) as { id: string };
  try {
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: /^08\.01\.2025: / })).toBeFocused();

    const day = page.getByRole("button", { name: /^08\.01\.2025: .*, 1 Beleg$/ });
    await expect(day).toBeVisible();
    await day.click();
    const link = page.getByRole("link", { name: /Kalenderbeitrag Verband/ });
    await expect(link).toHaveAttribute("href", `/app/belege?jahr=2025#entry-${id}`);
    await capturePrMedia(page, "kalender-belege");
    await link.click();
    await expect(page).toHaveURL(`/app/belege?jahr=2025#entry-${id}`);
    await expect(page.locator(":target")).toHaveAttribute("id", `entry-${id}`);
    await expect(page.locator(":target")).toBeInViewport();
  } finally {
    expect((await page.request.delete(`/api/v1/years/2025/entries/${id}`)).ok()).toBe(true);
  }
});

test("trennt Pendlerstrecken bei Umzug und späterem Stellenwechsel", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await clearKalender(page);
  const workplace = { strasse: "Werkweg 8", plz: "46535", ort: "Dinslaken" };
  const draft = {
    person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
    adressen: [{ id: "home", strasse: "Marktstraße", hausnr: "5", plz: "47051", ort: "Duisburg" }],
    bufa: "5201",
    bank: { keine: true },
    religion: [],
    staetten: [
      { ...workplace, id: "werk", label: "Nordbau AG", von: "2024-01-01", bis: "2025-09-30" },
      { ...workplace, id: "lager", label: "Westlager", von: "2025-10-01" },
    ],
  };
  expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
  await page.goto("/app/profil?jahr=2025");
  await page.getByRole("button", { name: /^Anschrift/ }).click();
  await page.getByRole("button", { name: /^Erste Tätigkeitsstätten/ }).click();
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  await expect(save).toBeHidden();
  await expect(page.getByRole("button", { name: /^Westlager/ })).toContainText("18 km");
  await expect(page.getByRole("button", { name: "Entfernung berechnen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Adresse hinzufügen" }).click();
  await page.getByRole("combobox", { name: "Adresse", exact: true }).last().fill("Hauptstraße 12a");
  await page.getByRole("option", { name: /^Hauptstraße 12a/ }).click();
  await page
    .getByLabel(/^Gewohnt bis/)
    .last()
    .fill("15.06.2025");
  await expect(page.getByText("Ab 16.06.2025")).toBeVisible();
  await expect(page.getByText("18 km", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Speichere zuerst das Profil.")).toHaveCount(0);
  await save.click();
  await expect(save).toBeHidden();
  await expect(page.getByText("12 km", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /^Erste Tätigkeitsstätten/ }).click();
  await expect(
    page.getByRole("img", { name: /Dinslaken bis 15.06.2025, Duisburg seit 16.06.2025, Nordbau AG/ }),
  ).toBeVisible();
  const routes = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Pendlerstrecken im Steuerjahr 2025" }) })
    .last();
  await expect(routes.getByRole("listitem")).toHaveText([
    /Dinslaken → Nordbau AG\s*01.01.–15.06./,
    /Duisburg → Nordbau AG\s*16.06.–30.09./,
    /Duisburg → Westlager\s*01.10.–31.12./,
  ]);
  await expect(routes.getByText(/^\d+ km$/)).toHaveText(["12 km", "18 km", "18 km"]);
  await expect(routes.getByRole("status")).toHaveCount(0);
  await expect(routes.getByRole("button")).toHaveCount(0);
  await page.getByRole("button", { name: "Beendet · 1" }).click();
  await expect(page.getByRole("button", { name: /^Nordbau AG/ })).toBeVisible();
  await page.evaluate("window.scrollTo(0, 0)");
  await capturePrMedia(page, "profil-umzug");
  const { profile } = await (await page.request.get("/api/v1/profile")).json();
  profile.adressen[0].von = "2025-06-17";
  expect((await page.request.put("/api/v1/profile", { data: profile })).ok()).toBe(true);
  await Promise.all(
    ["werk", "lager"].map(async (staette_id) => {
      expect(
        (
          await page.request.post("/api/v1/kalender/regeln", {
            data: { art: "fahrt", staette_id, wochentage: [1, 2, 3, 4, 5], alle_n_wochen: 1, ab: "2025-01-01" },
          })
        ).ok(),
      ).toBe(true);
    }),
  );
  await page.goto("/app/kalender?jahr=2025");
  await expect(page.getByRole("listitem").filter({ hasText: "Dinslaken → Nordbau AG" })).toHaveText(/22$/);
  await page.getByRole("button", { name: "Jahr", exact: true }).click();
  const count = async (label: string) => {
    const row = page.getByRole("listitem").filter({ hasText: label });
    await expect(row).toHaveText(/\d+$/);
    return Number(await row.locator("span").last().innerText());
  };
  const oldDays = await count("Dinslaken → Nordbau AG");
  const newDays = await count("Duisburg → Nordbau AG");
  expect(await count("Duisburg → Westlager")).toBeGreaterThan(0);
  await expect(page.getByText("Für 1 Fahrtag fehlt ein Wohnort im Profil.")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 1550 });
  await capturePrMedia(page, "kalender-strecken");
  async function checkWorkplace(date: string, label: string) {
    await page.getByRole("button", { name: date }).click();
    await expect(page.getByRole("button", { name: /^Fahrt ·/ })).toHaveText("Fahrt · " + label);
  }
  await checkWorkplace("30.09.2025", "Nordbau AG");
  await page.keyboard.press("Escape");
  await checkWorkplace("01.10.2025", "Westlager");
  await capturePrMedia(page, "kalender-valid-staetten");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^08\.01\.2025: / }).click();
  await page.getByRole("button", { name: "Beleg erfassen …" }).click();
  const calendar = page.getByRole("dialog", { name: "Beleg erfassen" });
  await calendar.getByLabel("Eintragsart").selectOption("n.wege");
  await calendar.getByLabel("Tätigkeitsstätte", { exact: true }).selectOption("werk");
  await expect(calendar.getByLabel("Einfache Entfernung (km)")).toHaveValue("12");
  const date = calendar.getByLabel(/^Datum/);
  await date.fill("2025-06-16");
  await expect(calendar.getByLabel("Wohnort")).toHaveValue("");
  await expect(calendar.getByLabel("Einfache Entfernung (km)")).toHaveValue("");
  await calendar.getByLabel("Wohnort").selectOption({ label: "Duisburg" });
  await expect(calendar.getByLabel("Einfache Entfernung (km)")).toHaveValue("18");
  await calendar.getByLabel("Einfache Entfernung (km)").fill("27");
  await date.fill("2025-01-08");
  await expect(calendar.getByLabel("Wohnort")).toHaveValue("home");
  await expect(calendar.getByLabel("Einfache Entfernung (km)")).toHaveValue("27");
  await calendar.getByRole("button", { name: "Verwerfen" }).click();
  await page.goto("/app/belege?jahr=2025");
  const dialog = page.getByRole("dialog");
  const created: string[] = [];
  const home = dialog.getByLabel("Wohnort");
  const work = dialog.getByLabel("Tätigkeitsstätte", { exact: true });
  const distance = dialog.getByLabel("Einfache Entfernung (km)");
  async function addRoute(label: string, km: number) {
    await page.getByRole("button", { name: "Eintrag erfassen" }).click();
    await dialog.getByLabel("Eintragsart").selectOption("n.wege");
    await dialog.getByLabel("Titel", { exact: true }).fill(`Arbeitsweg ab ${label}`);
    await home.selectOption({ label });
    await work.selectOption("werk");
    await expect(distance).toHaveValue(String(km));
    const car = dialog.getByLabel("Davon mit eigenem oder überlassenem Auto (km)");
    await car.fill(String(km));
    if (km === 12) {
      await home.selectOption({ label: "Duisburg" });
      await expect(distance).toHaveValue("18");
      await home.selectOption({ label });
      await work.selectOption("lager");
      await expect(distance).toHaveValue("");
      await work.selectOption("werk");
      await expect(distance).toHaveValue("12");
      await distance.scrollIntoViewIfNeeded();
      await capturePrMedia(page, "belege-wohnort");
      await distance.fill("17");
      await home.selectOption({ label: "Duisburg" });
      await expect(distance).toHaveValue("17");
      await distance.clear();
      await home.selectOption({ label });
      await expect(distance).toHaveValue("");
      await distance.fill("12");
      await home.selectOption({ label: "Duisburg" });
      await expect(distance).toHaveValue("12");
      await home.selectOption({ label });
      await expect(car).toHaveValue("12");
      await expect(dialog.getByText(/Vorschlag übernommen|Entfernung berechnen/)).toHaveCount(0);
    }
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" && /\/api\/v1\/years\/2025\/entries\/?$/.test(response.url()),
    );
    await dialog.getByRole("button", { name: "Eintrag speichern" }).click();
    created.push((await (await saved).json()).id);
    await expect(dialog).toBeHidden();
  }
  try {
    await addRoute("Dinslaken", 12);
    await addRoute("Duisburg", 18);
    await page.getByRole("button", { name: "Arbeitsweg ab Dinslaken bearbeiten" }).click();
    await home.selectOption({ label: "Duisburg" });
    await expect(distance).toHaveValue("12");
    const entries = await (await page.request.get("/api/v1/years/2025/entries?kind=n.wege")).json();
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: created[0],
          amountCent: oldDays * 12 * 30,
          payload: expect.objectContaining({ wohnort_id: expect.any(String) }),
        }),
        expect.objectContaining({ id: created[1], amountCent: newDays * 18 * 30 }),
      ]),
    );
    await dialog.getByRole("button", { name: "Verwerfen" }).click();
    expect((await page.request.put("/api/v1/profile", { data: draft })).ok()).toBe(true);
    await page.reload();
    await page.getByRole("button", { name: "Arbeitsweg ab Dinslaken bearbeiten" }).click();
    await expect(home.locator("option:checked")).toHaveText("Wohnort fehlt im Profil");
    await expect(distance).toHaveValue("12");
    await home.selectOption({ label: "Duisburg" });
    await expect(home).toHaveValue("home");
    await expect(distance).toHaveValue("12");
  } finally {
    await Promise.all(created.map((id) => page.request.delete(`/api/v1/years/2025/entries/${id}`)));
    await clearKalender(page);
    await page.request.put("/api/v1/profile", { data: { ...draft, staetten: [] } });
  }
});
