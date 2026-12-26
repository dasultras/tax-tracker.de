import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";

export const wage = {
  arbeitgeber_label: "Playwright GmbH",
  steuerklasse: 1,
  brutto_cent: 4_213_725,
  lohnsteuer_cent: 600_000,
  soli_cent: 0,
  kist_cent: 0,
  rv_an_cent: 0,
  rv_ag_cent: 0,
  kv_an_cent: 0,
  pv_an_cent: 0,
  av_an_cent: 0,
};

export async function testCards(
  page: Page,
  accessToken: string,
  readOnly: boolean,
  callTool: (name: string, args: object) => Promise<unknown>,
) {
  const host = execFileSync("bun", ["build", "e2e/mcp-host.ts", "--format=iife", "--minify"], { encoding: "utf8" });
  await page.route("**/mcp-test-host", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>body{margin:0}iframe{display:block;width:100%;border:none}</style>`,
    }),
  );
  await page.route("**/mcp", (route) =>
    route.continue({ headers: { ...route.request().headers(), authorization: `Bearer ${accessToken}` } }),
  );
  await page.goto("/mcp-test-host");
  await page.addScriptTag({ content: host });
  const frame = page.frameLocator("iframe");
  const control = (name: string | RegExp) => frame.getByRole("button", { name, exact: true });
  const jahr = 2025;
  async function show(name: string, args: Record<string, unknown>, dark = false, tools = true) {
    await page.evaluate(
      (params) => window.showCard(params.name, params.args, params.dark ? "dark" : "light", params.tools),
      { name, args, dark, tools },
    );
    await expect(frame.locator("article")).toBeVisible();
  }
  async function remount() {
    await page.evaluate(() => window.remountCard());
    await expect(frame.locator("article")).toBeVisible();
  }
  async function fit(width: number) {
    await page.mouse.move(0, 0);
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => frame.locator("body").evaluate((node) => node.scrollWidth)).toBe(width);
    await expect
      .poll(() =>
        frame
          .locator("body")
          .evaluate(
            (node) => node.scrollHeight <= node.clientHeight + 1 && node.scrollHeight <= window.innerHeight + 1,
          ),
      )
      .toBe(true);
    const height = await page.locator("iframe").evaluate((node) => node.clientHeight);
    await page.setViewportSize({ width, height });
  }
  if (readOnly) {
    await show("get_kalender", { jahr, monat: 2 }, true);
    await fit(320);
    await expect(frame.getByRole("heading", { name: "Februar 2025" })).toBeVisible();
    await expect(control(/^19\. Februar/)).toBeDisabled();
    await expect(control("Speichern")).toHaveCount(0);
    await expect(frame.locator("article")).toHaveCSS("background-color", "rgb(40, 17, 35)");
    return;
  }
  await acknowledgeEricNotice(page);
  const profile = await page.request.put("/api/v1/profile", {
    data: {
      person: {},
      adressen: [{ id: "home" }],
      bank: { keine: true },
      religion: [],
      staetten: [
        {
          id: "office",
          label: "Privater Arbeitsplatz",
          ki_name: "Büro 1",
          strasse: "Testweg 1",
          ort: "Testort",
          plz: "12345",
          von: "2025-01-01",
          bis: "2025-02-25",
        },
      ],
    },
  });
  expect(profile.ok()).toBe(true);
  await callTool("add_entry", {
    jahr,
    kind: "lstb",
    titel: "Lohn",
    herkunft: "beleg",
    payload: wage,
    idempotency_key: "card-wage",
  });
  await callTool("add_entry", {
    jahr,
    kind: "n.fortbildung",
    titel: "Fortbildung",
    herkunft: "beleg",
    payload: { betrag_cent: 171700 },
    idempotency_key: "card-course",
  });
  await callTool("add_entry", {
    jahr,
    kind: "offen",
    titel: "Rechnung",
    herkunft: "beleg",
    payload: {},
    idempotency_key: "card-open",
  });
  await show("get_year_status", { jahr });
  await expect(frame.getByText("2 von 3")).toBeVisible();
  await expect(frame.getByText("487,00 €")).toBeVisible();
  await fit(552);
  await capturePrMedia(page, "year-desktop");
  await fit(390);
  await capturePrMedia(page, "year-mobile");
  await show("get_year_status", { jahr }, true);
  await fit(390);
  await capturePrMedia(page, "year-dark");
  await show("get_year_status", {});
  await expect(frame.getByText("Steuerjahre")).toBeVisible();
  await show("add_entry", {
    jahr,
    kind: "n.arbeitsmittel",
    titel: "Bürostuhl",
    datum: "2025-02-14",
    herkunft: "beleg",
    payload: {
      betrag_cent: 18900,
      ust_pct: 19,
      beruflicher_anteil_pct: 100,
      ist_computer: false,
      nutzungsdauer_jahre: 3,
    },
  });
  await expect(control("Bearbeiten")).toBeVisible();
  await fit(390);
  await capturePrMedia(page, "entry-mobile");
  await control("Bearbeiten").press("Enter");
  await fit(320);
  await frame.getByLabel("Kaufpreis").fill("199,99");
  await control("Speichern").click();
  await expect(frame.getByText("199,99 €")).toBeVisible();
  await remount();
  await expect(frame.getByText("199,99 €")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /Eintrag [\da-f-]+ .*2025.*geändert.*list_entries/);
  await fit(552);
  await capturePrMedia(page, "entry-desktop");
  await control("Löschen").click();
  await fit(320);
  await capturePrMedia(page, "confirm-mobile");
  await control("Abbrechen").click();
  await expect(control("Bearbeiten")).toBeVisible();
  await control("Löschen").click();
  await control("Ja, löschen").click();
  await expect(frame.getByText("Eintrag gelöscht.")).toBeVisible();
  await remount();
  await expect(frame.getByText("Eintrag gelöscht.")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /Eintrag [\da-f-]+ .*2025.*gelöscht.*list_entries/);
  await show("add_entry", { jahr, kind: "n.homeoffice", titel: "Homeoffice", herkunft: "nutzer", payload: {} });
  await expect(frame.getByText("0,00 €")).toBeVisible();
  await callTool("add_tagesregel", {
    art: "fahrt",
    staette_id: "office",
    wochentage: [1, 2],
    alle_n_wochen: 1,
    ab: "2025-02-01",
    bis: "2025-02-25",
  });
  await callTool("add_tagesregel", {
    art: "homeoffice",
    wochentage: [3, 5],
    alle_n_wochen: 1,
    ab: "2025-02-01",
    bis: "2025-02-14",
  });
  await remount();
  await expect(frame.getByText("24,00 €")).toBeVisible();
  await show("get_kalender", { jahr, monat: 1 });
  await control("Nächster Monat").click();
  await control(/^19\. Februar/).click();
  await control(/^21\. Februar/).click();
  await fit(390);
  await capturePrMedia(page, "calendar-mobile");
  await fit(320);
  await expect(control("Speichern")).toBeVisible();
  await fit(552);
  await capturePrMedia(page, "calendar-desktop");
  await control("Speichern").click();
  await expect(control("19. Februar, Homeoffice")).toBeVisible();
  await expect(control("21. Februar, Homeoffice")).toBeVisible();
  await remount();
  await control("Nächster Monat").click();
  await expect(control("19. Februar, Homeoffice")).toBeVisible();
  await expect(control("21. Februar, Homeoffice")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /19.02.2025.*21.02.2025.*get_kalender/);
  async function remove(day: number) {
    await control(`${day}. Februar, Homeoffice`).click();
    await control("Ausnahme entfernen").click();
    await control("Ja, entfernen").click();
    await expect(frame.getByText("Die Ausnahme wurde entfernt.")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute(
      "data-change",
      new RegExp(`Ausnahme für ${day}.02.2025 entfernt.*get_kalender`),
    );
  }
  await remove(19);
  await remove(21);
  await control(/^22\. Februar/).click();
  await control(/^26\. Februar/).click();
  await frame.getByLabel("Tagesart").selectOption({ label: "Fahrt · Büro 1" });
  await control("Speichern").click();
  await expect(frame.getByText("Gespeichert: 22.02.2025. Nicht gespeichert: 26.02.2025.")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /22.02.2025.*26.02.2025.*get_kalender/);
  await expect(control("22. Februar, Fahrt")).toBeVisible();
  await expect(control("26. Februar, Frei")).toBeVisible();
  await control(/^20\. Februar/).click();
  await frame.getByLabel(/Wöchentlich/).check();
  await control("Speichern").click();
  await expect(control("27. Februar, Homeoffice")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /Wochenregel.*Do.*20.02.2025.*get_kalender/);
  await show("get_kalender", { jahr, monat: 2 }, false, false);
  await expect(control(/^19\. Februar/)).toBeDisabled();
}
