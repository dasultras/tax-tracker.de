import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { acknowledgeEricNotice } from "./eric-notice";
import { capturePrMedia } from "./pr-media";
import { expectAlignedAnswers } from "./save-year";

export const cardAccount = "Mika";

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

function fitsOneLine(node: Element) {
  return node.clientHeight <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight));
}

export async function testCards(
  page: Page,
  accessToken: string,
  readOnly: boolean,
  callTool: (name: string, args: object) => Promise<unknown>,
) {
  const host = execFileSync("bun", ["build", "e2e/mcp-host.ts", "--format=iife", "--minify"], { encoding: "utf8" });
  let dropReply: string | undefined;
  const calls: string[] = [];
  async function openCardHost(target: Page) {
    await target.route("**/mcp-test-host", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><style>body{margin:0}iframe{display:block;width:100%;border:none}</style>`,
      }),
    );
    await target.route("**/mcp", async (route) => {
      const request = route.request();
      const headers = { ...request.headers(), authorization: `Bearer ${accessToken}` };
      if (target !== page) return route.continue({ headers });
      const { method, params } = request.postDataJSON();
      if (method === "tools/call") calls.push(params.name);
      if (!dropReply || params.name !== dropReply) return route.continue({ headers });
      dropReply = undefined;
      await route.fetch({ headers });
      await route.abort("connectionreset");
    });
    await target.goto("/mcp-test-host");
    await target.addScriptTag({ content: host });
  }
  await openCardHost(page);
  const frame = page.frameLocator("iframe");
  const refreshFailed = frame.getByText(/Aktualisierung fehlgeschlagen/);
  const control = (name: string | RegExp) => frame.getByRole("button", { name, exact: true });
  const jahr = 2025;
  async function show(name: string, args: Record<string, unknown>, dark = false, tools = true) {
    await page.evaluate(
      (params) => window.showCard(params.name, params.args, params.dark ? "dark" : "light", params.tools),
      { name, args, dark, tools },
    );
    await expect(frame.locator("article")).toBeVisible();
  }
  async function remount(rejectTool?: string) {
    const before = calls.length;
    await page.evaluate((name) => window.remountCard(name), rejectTool);
    await expect(frame.locator("article")).toBeVisible();
    if (!rejectTool) return;
    await expect(page.locator("iframe")).toHaveAttribute("data-rejected-tool", rejectTool);
    expect(calls.slice(before)).toEqual([]);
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
  const question = (name: RegExp) => frame.getByRole("radiogroup", { name });
  const option = (name: RegExp, answer: "Ja" | "Nein") =>
    question(name).getByRole("radio", { name: answer, exact: true });
  const check = control("Änderungen prüfen");
  const save = control("Entwurf speichern");
  const changes = frame.locator("dl > div");
  const savedPatch = async () => JSON.parse((await page.locator("body").getAttribute("data-patch"))!);
  const editYear = control(/Offene Angaben klären|Jahresangaben bearbeiten/);
  const backToChat = (card = frame) =>
    card.locator("article").evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  if (readOnly) {
    await show("get_year_status", { jahr });
    await expect(frame.getByRole("heading", { name: "Steuerjahr 2025" })).toBeVisible();
    await expect(editYear).toHaveCount(0);
    await show("list_documents", { jahr });
    await expect(frame.getByRole("heading", { name: "Belege 2025" })).toBeVisible();
    await expect(frame.locator("button,input")).toHaveCount(0);
    await show("get_antraege", { jahr });
    await expect(question(/Sparzulage/).getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(option(/Sparzulage/, "Nein")).toBeDisabled();
    await expect(check).toHaveCount(0);
    await show("get_kalender", { jahr, monat: 2 }, true);
    await fit(320);
    await expect(frame.getByRole("heading", { name: "Februar 2025" })).toBeVisible();
    await expect(control(/^19\. Februar/)).toBeDisabled();
    await expect(control("Speichern")).toHaveCount(0);
    await expect(frame.locator("article")).toHaveCSS("background-color", "rgb(40, 17, 35)");
    return;
  }
  await callTool("add_entry", { jahr: 2023, kind: "offen", titel: "Bürostuhl", herkunft: "beleg", payload: {} });
  const docs = { jahr: 2023 };
  await page.context().grantPermissions(["local-network-access"]);
  await show("list_documents", docs);
  const files = frame.locator('input[type="file"]');
  const upload = control("Dateien auswählen");
  const assign = control("Beleg zuordnen");
  const receipt = { name: "Rechnung.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nStuhl\n%%EOF") };
  await fit(552);
  await expect(upload).toBeVisible();
  await expect(files).toHaveAttribute("accept", "application/pdf,image/jpeg,image/png,image/webp");
  const hostPage = page.locator("body");
  await expect(hostPage).not.toHaveAttribute("data-link");
  await expect(frame.getByText(/Lohnsteuerbescheinigungen und Bescheide.*Vertraulich \(B\)/)).toBeVisible();
  await control("Belege öffnen").click();
  await expect(hostPage).toHaveAttribute("data-link", new URL("/app/belege?jahr=2023", page.url()).href);
  expect(calls).not.toContain("create_document_upload");
  await hostPage.evaluate((body) => body.removeAttribute("data-link"));
  await files.evaluate((input) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(26 * 1024 * 1024)], "Zu groß.pdf", { type: "application/pdf" }));
    data.items.add(new File([], "Leer.pdf", { type: "application/pdf" }));
    if (!(input instanceof HTMLInputElement)) throw new Error();
    input.files = data.files;
    input.dispatchEvent(new Event("change"));
  });
  await expect(frame.getByText(/höchstens 25 MiB/)).toHaveCount(2);
  await expect(upload).toBeVisible();
  expect(calls).not.toContain("create_document_upload");
  const chooser = page.waitForEvent("filechooser");
  await upload.click();
  await (await chooser).setFiles([{ ...receipt, name: "<b>Fehler.pdf", buffer: Buffer.from("invalid") }, receipt]);
  await expect(frame.getByText("<b>Fehler.pdf")).toBeVisible();
  await expect(frame.getByText(/Dateiinhalt passt nicht/)).toBeVisible();
  await expect(frame.getByText("Rechnung.pdf")).toBeVisible();
  await expect(frame.getByText("Offen", { exact: true })).toBeVisible();
  await assign.click();
  const picker = frame.getByRole("combobox", { name: "Eintrag", exact: true });
  await expect(picker).toBeVisible();
  await picker.selectOption({ label: "Bürostuhl" });
  dropReply = "list_documents";
  await control("Zuordnen").click();
  await expect(refreshFailed).toBeVisible();
  await expect(upload).toBeEnabled();
  await expect(assign).toBeEnabled();
  await remount();
  await expect(frame.getByText("Zugeordnet: Bürostuhl")).toBeVisible();
  await files.setInputFiles({ ...receipt, name: "Quittung.pdf", buffer: Buffer.from("%PDF-1.7\nQuittung\n%%EOF") });
  await expect(frame.locator("dt")).toHaveText(["Quittung.pdf", "Rechnung.pdf"]);
  await fit(552);
  await capturePrMedia(page, "upload-desktop");
  await fit(390);
  await capturePrMedia(page, "upload-mobile");
  await show("list_documents", docs, true);
  await expect(upload).toBeVisible();
  const documentsRefresh = Promise.withResolvers<void>();
  await page.route("**/mcp", (route) => documentsRefresh.promise.then(() => route.fallback()), { times: 1 });
  try {
    await Promise.all([page.waitForRequest("**/mcp"), remount()]);
    await expect(frame.locator("dt")).toHaveText(["Quittung.pdf", "Rechnung.pdf"]);
    await expect(frame.locator("button,input")).toHaveCount(0);
  } finally {
    documentsRefresh.resolve();
  }
  await expect(upload).toBeVisible();
  await fit(320);
  await capturePrMedia(page, "upload-dark");
  let attempt = 0;
  await page.route(
    "**/api/v1/documents/upload",
    (route) => (++attempt === 2 ? route.abort("connectionreset") : route.continue()),
    { times: 5 },
  );
  await files.setInputFiles(
    Array.from({ length: 5 }, (_, i) => ({
      ...receipt,
      name: `Beleg ${i}.pdf`,
      buffer: Buffer.from(`%PDF-1.7\n${i}\n%%EOF`),
    })),
  );
  await expect(frame.locator("dl > div").filter({ hasText: "Beleg 1.pdf" })).toContainText("Upload nicht bestätigt.");
  await expect(frame.getByText("Beleg 4.pdf")).toBeVisible();
  await expect(upload).toBeVisible();
  await expect(frame.getByText(/blockiert/)).toHaveCount(0);
  await page.route("**/api/v1/documents/upload", (route) => route.abort(), { times: 1 });
  dropReply = "list_documents";
  await files.setInputFiles(receipt);
  await expect(refreshFailed).toBeVisible();
  await expect(frame.locator("dl > div").filter({ hasText: "Rechnung.pdf" })).toContainText("Upload nicht bestätigt.");
  await expect(upload).toBeVisible();
  await expect(assign).toBeEnabled();
  dropReply = "list_documents";
  await remount();
  await expect(refreshFailed).toBeVisible();
  await expect(frame.getByText(/blockiert/)).toHaveCount(0);
  await expect(frame.getByText("Quittung.pdf")).toBeVisible();
  await expect(upload).toBeEnabled();
  await expect(assign).toBeEnabled();
  await remount("list_documents");
  await expect(refreshFailed).toBeVisible();
  await expect(frame.locator("dt")).toHaveText(["Quittung.pdf", "Rechnung.pdf"]);
  await remount();
  await expect(upload).toBeVisible();
  await expect(frame.getByText("Und 1 weitere")).toBeVisible();
  await expect(refreshFailed).toHaveCount(0);
  await expect(frame.locator("dt")).toHaveCount(5);
  await expect(frame.getByText("Offen", { exact: true })).toHaveCount(5);
  await page.route("**/api/v1/documents/upload", (route) => route.abort(), { times: 1 });
  dropReply = "list_documents";
  await files.setInputFiles(receipt);
  await expect(refreshFailed).toBeVisible();
  await expect(frame.getByText(/Upload.*Chat.*blockiert/)).toBeVisible();
  await expect(upload).toHaveCount(0);
  await control("Belege in der Web-App öffnen").click();
  await expect(page.locator("body")).toHaveAttribute("data-link", new URL("/app/belege?jahr=2023", page.url()).href);
  await show("list_documents", docs, false, false);
  await expect(frame.getByText("Und 1 weitere")).toBeVisible();
  await expect(frame.getByText(new URL("/app/belege?jahr=2023", page.url()).href)).toBeVisible();
  const year = { jahr: 2024 };
  await show("get_antraege", year);
  await expect(frame.getByRole("radio")).toHaveCount(8);
  await expect(control(/Antwort zurücknehmen/)).toHaveCount(0);
  await expect(question(/Günstigerprüfung/)).toHaveAccessibleDescription(/persönlicher Steuertarif/);
  const taxHint = frame.getByText(/persönlicher Steuertarif/);
  await expect(taxHint).toBeHidden();
  const details = frame.getByLabel(/Hinweis zu .*Günstigerprüfung/);
  await details.click();
  await expect(taxHint).toBeVisible();
  await expect(question(/Günstigerprüfung/).getByRole("radio", { checked: true })).toHaveCount(0);
  await details.press("Enter");
  await expect(taxHint).toBeHidden();
  await expect(check).toBeDisabled();
  await expect(frame.getByRole("radiogroup")).toHaveCount(4);
  await option(/Sparzulage/, "Ja").press("Space");
  const undoSavings = control(/Antwort zurücknehmen.*Sparzulage/);
  await expect(undoSavings).toHaveText("");
  await expect(undoSavings.locator("svg")).toBeVisible();
  await undoSavings.press("Enter");
  await expect(undoSavings).toHaveCount(0);
  await expect(option(/Sparzulage/, "Ja")).toBeFocused();
  await expect(check).toBeDisabled();
  await option(/Sparzulage/, "Nein").press("ArrowLeft");
  await expect(option(/Sparzulage/, "Ja")).toBeChecked();
  await option(/Günstigerprüfung/, "Ja").check();
  await expect(frame.getByText(/sonst fehlt die Günstigerprüfung/)).toBeVisible();
  await backToChat();
  await expect(option(/Sparzulage/, "Ja")).toBeChecked();
  await fit(552);
  await expectAlignedAnswers(frame, true);
  await capturePrMedia(page, "requests-desktop");
  await fit(390);
  await capturePrMedia(page, "requests-mobile");
  await fit(320);
  await expectAlignedAnswers(frame, false);
  await check.click();
  await expect(changes).toHaveText(["GünstigerprüfungOffen → Ja", "Arbeitnehmer-SparzulageOffen → Ja"]);
  await expect(page.locator("body")).not.toHaveAttribute("data-patch");
  await fit(320);
  await capturePrMedia(page, "requests-confirm");
  await save.click();
  await expect(frame.getByText("Anträge gespeichert.")).toBeVisible();
  expect(await savedPatch()).toEqual({ ...year, antraege: { spar_zulage: true }, kap: { guenstiger: true } });
  await expect(page.locator("body")).toHaveAttribute("data-change", /Anträge.*2024.*Sparzulage: Ja/);
  await remount("get_antraege");
  await expect(refreshFailed).toBeVisible();
  await expect(question(/Sparzulage/).getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(option(/Sparzulage/, "Ja")).toBeDisabled();
  await expect(option(/Günstigerprüfung/, "Ja")).toBeDisabled();
  await expect(check).toHaveCount(0);
  await remount();
  await expect(option(/Sparzulage/, "Ja")).toBeChecked();
  await expect(option(/Sparzulage/, "Ja")).toBeEnabled();
  await expect(option(/Günstigerprüfung/, "Ja")).toBeChecked();
  await expect(question(/Kirchensteuer/).getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(check).toBeDisabled();
  await expect(refreshFailed).toHaveCount(0);
  async function answerChurchTax(from: "Offen" | "Nein", to: "Offen" | "Nein", patch: object) {
    if (to === "Offen") await control(/Antwort zurücknehmen.*Kirchensteuer/).click();
    else await option(/Kirchensteuer/, to).check();
    await check.click();
    await expect(changes).toHaveText([`Kirchensteuer (KAP)${from} → ${to}`]);
    await save.click();
    await expect(frame.getByText("Anträge gespeichert.")).toBeVisible();
    expect(await savedPatch()).toEqual({ ...year, ...patch });
    await remount();
    await expect(question(/Kirchensteuer/).getByRole("radio", { checked: true })).toHaveCount(to === "Offen" ? 0 : 1);
    await expect(option(/Kirchensteuer/, "Nein")).toBeChecked({ checked: to === "Nein" });
    await expect(check).toBeDisabled();
  }
  await answerChurchTax("Offen", "Nein", { antraege: { kist_kap: false } });
  await answerChurchTax("Nein", "Offen", { zuruecknehmen: ["antraege.kist_kap"] });
  await undoSavings.click();
  await check.click();
  const savingsHint = "Hattest du 2024 wieder vermögenswirksame Leistungen?";
  await page.route(
    "**/mcp",
    async (route) => {
      const { id, params } = route.request().postDataJSON();
      if (params.name !== "get_antraege") return route.fallback();
      const structuredContent = Object.assign({}, await callTool("get_antraege", year), {
        sparzulageHinweis: savingsHint,
      });
      const result = { content: [], structuredContent, _meta: { canWrite: true } };
      return route.fulfill({ json: { jsonrpc: "2.0", id, result } });
    },
    { times: 2 },
  );
  await save.click();
  await expect(frame.getByText(savingsHint)).toBeVisible();
  await expect(question(/Sparzulage/).getByRole("radio", { checked: true })).toHaveCount(0);
  await show("get_antraege", year, true);
  await fit(390);
  await capturePrMedia(page, "requests-dark");
  await callTool("update_year_angaben", { ...year, kap: { guenstiger: false, sparer_pb_nicht_erklaert_cent: 500 } });
  await backToChat();
  await expect(option(/Günstigerprüfung/, "Nein")).toBeChecked();
  await option(/Günstigerprüfung/, "Ja").check();
  await check.click();
  await save.click();
  await expect(frame.getByText(/Sparer-Pauschbetrag/)).toBeVisible();
  const message = "Dieses Steuerjahr wurde übermittelt und ist schreibgeschützt.";
  const saved = await callTool("get_antraege", year);
  await page.route(
    "**/mcp",
    (route) => {
      const { id, params } = route.request().postDataJSON();
      const result =
        params.name === "update_year_angaben"
          ? { isError: true, structuredContent: { status: 409, message } }
          : { structuredContent: saved, _meta: { canWrite: false } };
      return route.fulfill({ json: { jsonrpc: "2.0", id, result: { content: [], ...result } } });
    },
    { times: 2 },
  );
  await save.click();
  await expect(option(/Günstigerprüfung/, "Nein")).toBeChecked();
  await expect(option(/Günstigerprüfung/, "Nein")).toBeDisabled();
  await expect(check).toHaveCount(0);
  await expect(frame.getByRole("status")).toHaveText(message);
  await show("get_antraege", year, true, false);
  await expect(option(/Günstigerprüfung/, "Nein")).toBeChecked();
  await expect(option(/Günstigerprüfung/, "Nein")).toBeDisabled();
  await acknowledgeEricNotice(page);
  const profile = await page.request.put("/api/v1/profile", {
    data: {
      person: { name: "Muster", geburtsdatum: "1990-01-21" },
      adressen: [{ id: "home", strasse: "Musterweg", hausnr: "1", plz: "46535", ort: "Musterort" }],
      bufa: "5101",
      stnr13: "5101012345678",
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
  await show("get_year_status", {});
  await expect(frame.getByText(String(jahr), { exact: true })).toHaveCount(0);
  await callTool("add_entry", {
    jahr,
    kind: "lstb",
    titel: "Lohn",
    herkunft: "beleg",
    payload: wage,
    idempotency_key: "card-wage",
  });
  await remount();
  await expect(frame.getByText(String(jahr), { exact: true })).toBeVisible();
  await show("get_year_status", { jahr });
  await expect(frame.getByText("1 von 1")).toBeVisible();
  await expect(frame.getByText(/Noch offen .*ELStAM-Freibetrag/)).toBeVisible();
  await callTool("add_entry", {
    jahr,
    kind: "n.fortbildung",
    titel: "Fortbildung",
    herkunft: "beleg",
    payload: { betrag_cent: 171700 },
    idempotency_key: "card-course",
  });
  await backToChat();
  await expect(frame.getByText("2 von 2")).toBeVisible();
  await callTool("add_entry", {
    jahr,
    kind: "offen",
    titel: "Rechnung",
    herkunft: "beleg",
    payload: {},
    idempotency_key: "card-open",
  });
  const refresh = Promise.withResolvers<void>();
  await page.route("**/mcp", (route) => refresh.promise.then(() => route.fallback()), { times: 1 });
  try {
    await Promise.all([page.waitForRequest("**/mcp"), remount()]);
    await expect(frame.getByText("1 von 1")).toBeVisible();
  } finally {
    refresh.resolve();
  }
  await expect(frame.getByText("2 von 3")).toBeVisible();
  await expect(frame.getByText("Noch nicht geprüft")).toBeVisible();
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
  const yearPage = await page.context().newPage();
  await openCardHost(yearPage);
  await yearPage.evaluate((args) => window.showCard("get_year_status", args, "light"), { jahr });
  const yearFrame = yearPage.frameLocator("iframe");
  const amount = (label: string) => yearFrame.locator("dl > div").filter({ hasText: label }).locator("dd");
  async function expectYear(assigned: string, expenses: string, excess: string) {
    await backToChat(yearFrame);
    await expect(yearFrame.getByText(assigned, { exact: true })).toBeVisible();
    await expect(amount("Werbungskosten")).toHaveText(expenses);
    await expect(amount("Über dem Pauschbetrag")).toHaveText(excess);
  }
  await expectYear("2 von 3", "1.717,00 €", "487,00 €");
  await show("add_entry", {
    jahr,
    kind: "n.arbeitsmittel",
    titel: "Bürostuhl",
    datum: "2025-02-14",
    herkunft: "beleg",
    payload: {
      betrag_cent: 18900,
      ust_pct: 19,
      beruflicher_anteil_pct: 50,
      ist_computer: false,
      nutzungsdauer_jahre: 3,
    },
  });
  await expect(control("Bearbeiten")).toBeVisible();
  await expect(frame.getByText("50 %", { exact: true })).toBeVisible();
  await expectYear("3 von 4", "1.811,50 €", "581,50 €");
  await fit(390);
  await capturePrMedia(page, "entry-mobile");
  await control("Bearbeiten").press("Enter");
  await fit(320);
  await frame.getByLabel("Kaufpreis").fill("199,99");
  await control("Speichern").click();
  await expect(frame.getByText("199,99 €")).toBeVisible();
  await expectYear("3 von 4", "1.817,00 €", "587,00 €");
  await remount("list_entries");
  await expect(frame.getByText("Stand im Chat")).toBeVisible();
  await expect(frame.getByText("189,00 €")).toBeVisible();
  await expect(control("Bearbeiten")).toHaveCount(0);
  await expect(control("Löschen")).toHaveCount(0);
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
  expect(calls).not.toContain("delete_entry");
  expect(await callTool("get_year_status", { jahr })).toMatchObject({
    summary: { entryCount: 4, offenCount: 1, werbungskostenCent: 181_700 },
    vorschau: { ueberPauschbetragCent: 58_700 },
  });
  await control("Löschen").click();
  await control("Ja, löschen").click();
  await expect(frame.getByText("Eintrag gelöscht.")).toBeVisible();
  expect(calls.filter((name) => name === "delete_entry")).toHaveLength(1);
  await expectYear("2 von 3", "1.717,00 €", "487,00 €");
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
  await expectYear("3 von 4", "1.741,00 €", "511,00 €");
  await show("get_kalender", { jahr, monat: 1 });
  await control("Nächster Monat").click();
  const weekly = frame.getByLabel(/Wöchentlich/);
  await control(/^18\. Februar/).click();
  await weekly.check();
  await control(/^18\. Februar/).click();
  await control(/^19\. Februar/).click();
  await expect(weekly).not.toBeChecked();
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
  await expectYear("3 von 4", "1.753,00 €", "523,00 €");
  await remount("get_kalender");
  await control("Nächster Monat").click();
  await expect(control("19. Februar, Frei")).toBeDisabled();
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
  await expectYear("3 von 4", "1.747,00 €", "517,00 €");
  await remove(21);
  await expectYear("3 von 4", "1.741,00 €", "511,00 €");
  await yearPage.close();
  await control(/^22\. Februar/).click();
  await control(/^26\. Februar/).click();
  await frame.getByLabel("Tagesart").selectOption({ label: "Fahrt · Büro 1" });
  await control("Speichern").click();
  await expect(frame.getByText("Gespeichert: 22.02.2025. Nicht gespeichert: 26.02.2025.")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /22.02.2025.*26.02.2025.*get_kalender/);
  await expect(control("22. Februar, Fahrt")).toBeVisible();
  await expect(control("26. Februar, Frei")).toBeVisible();
  await control(/^20\. Februar/).click();
  await weekly.check();
  await control("Speichern").click();
  await expect(control("27. Februar, Homeoffice")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-change", /Wochenregel.*Do.*20.02.2025.*get_kalender/);
  await control(/^26\. Februar/).click();
  await weekly.check();
  dropReply = "add_tagesregel";
  await control("Speichern").click();
  await expect(frame.getByRole("status")).toHaveText(/Nicht bestätigt.*Wochenregel.*Mi.*26\.02\.2025.*Jahresende/);
  await expect(control("26. Februar, Homeoffice")).toBeVisible();
  await callTool("add_ausnahme", { art: "urlaub", ab: "2025-03-03", bis: "2025-03-05" });
  await show("get_kalender", { jahr, monat: 3 });
  await control(/^4\. März/).click();
  await control("Ausnahme entfernen").click();
  dropReply = "delete_ausnahme";
  await control("Ja, entfernen").click();
  await expect(frame.getByRole("status")).toHaveText(/Nicht bestätigt.*03\.03\.2025.*05\.03\.2025/);
  await expect(control("4. März, Frei")).toBeVisible();
  await show("get_kalender", { jahr, monat: 2 }, false, false);
  await expect(control(/^19\. Februar/)).toBeDisabled();

  async function openTask(action: string, path: string, width: number) {
    const url = new URL(path, page.url()).href;
    await control(action).click();
    await expect(page.locator("body")).toHaveAttribute("data-link", url);
    await page.context().clearCookies();
    const task = await page.context().newPage();
    await task.setViewportSize({ width, height: 900 });
    const denied = await task.request.get(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      maxRedirects: 0,
    });
    expect(denied.status()).toBe(307);
    await task.goto(url);
    await expect(task).toHaveURL(/\/login\?/);
    expect(new URL(task.url()).searchParams.get("callbackURL")).toBe(path);
    await task.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
    await task.getByRole("button", { name: cardAccount }).click();
    await expect(task).toHaveURL(url);
    await expect(task.getByRole("navigation").filter({ hasNotText: "Impressum" })).toHaveCount(0);
    return task;
  }
  await show("get_profile_status", {});
  await expect(frame.getByText("Offen")).toHaveCount(2);
  const setup = await openTask("Einrichtung fortsetzen", "/einrichtung", 390);
  await setup.setViewportSize({ width: 320, height: 800 });
  expect(await setup.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await setup.setViewportSize({ width: 390, height: 844 });
  await setup.getByLabel("Vorname", { exact: true }).fill(cardAccount);
  await setup.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(setup.getByText("Zertifikat hochladen")).toBeVisible();
  await backToChat();
  await expect(frame.getByText("Erledigt")).toHaveCount(2);
  await fit(390);
  await capturePrMedia(page, "setup-mobile");
  await fit(552);
  await capturePrMedia(page, "setup-desktop");
  await setup.setViewportSize({ width: 1200, height: 900 });
  await expect(setup.getByText("Profil gespeichert.", { exact: true })).toHaveCount(0);
  await capturePrMedia(setup, "setup-certificate");
  await setup.locator('input[type="file"]').setInputFiles({
    name: "beispiel.pfx",
    mimeType: "application/x-pkcs12",
    buffer: Buffer.from("fixture-setup"),
  });
  const pin = "123456";
  await setup.getByLabel("Passwort des Zertifikats").fill(pin);
  await setup.getByRole("button", { name: "Zertifikat speichern" }).click();
  await expect(setup.getByText("Fertig", { exact: true })).toBeVisible();
  expect((await setup.request.get("/bescheinigungen/2027")).status()).toBe(404);
  await setup.close();
  await backToChat();
  await expect(frame.getByText("Erledigt")).toHaveCount(3);
  await remount("get_profile_status");
  await expect(refreshFailed).toBeVisible();
  await expect(frame.getByText("Offen")).toHaveCount(2);
  await remount();
  await expect(frame.getByText("Erledigt")).toHaveCount(3);
  await expect(refreshFailed).toHaveCount(0);
  await expect(control("Einrichtung fortsetzen")).toHaveCount(0);
  await expect(hostPage).toHaveAttribute("data-link", new URL("/einrichtung", page.url()).href);
  await fit(552);
  await capturePrMedia(page, "setup-complete");
  await control("Profil ändern").click();
  const profileUrl = new URL("/app/profil", page.url()).href;
  await expect(hostPage).toHaveAttribute("data-link", profileUrl);
  await control("Zertifikate verwalten").click();
  const certificateUrl = new URL("/app/zertifikate", page.url()).href;
  await expect(hostPage).toHaveAttribute("data-link", certificateUrl);
  await show("get_profile_status", {}, false, false);
  await expect(frame.getByText(profileUrl)).toBeVisible();
  await expect(frame.getByText(certificateUrl)).toBeVisible();
  await show("get_profile_status", {}, true);
  await fit(320);
  await capturePrMedia(page, "setup-dark");

  const path = "/bescheinigungen/2024";
  await show("get_bescheinigungen", year, false, false);
  await expect(frame.getByText(new URL(path, page.url()).href)).toBeVisible();
  await show("get_bescheinigungen", year);
  await fit(390);
  await capturePrMedia(page, "receipts-start-mobile");
  const receipts = await openTask("Bei ELSTER abrufen", path, 1200);
  await receipts.getByRole("textbox", { name: /^Steuer-ID/ }).fill("86095742719");
  await receipts.getByRole("button", { name: "Speichern", exact: true }).click();
  async function retrieve() {
    await receipts.getByLabel("Passwort des Zertifikats").fill(pin);
    await receipts.getByRole("button", { name: "Abrufen", exact: true }).click();
  }
  await receipts.getByRole("button", { name: "Abbrechen" }).click();
  await expect(receipts.getByText("Abruf abgebrochen.")).toBeVisible();
  await receipts.getByRole("button", { name: "Erneut abrufen" }).click();
  await retrieve();
  await receipts.getByRole("button", { name: "Abruf einschalten" }).click();
  await receipts.getByRole("button", { name: "Schließen" }).click();
  await receipts.getByRole("button", { name: "Erneut abrufen" }).click();
  await receipts.setViewportSize({ width: 390, height: 844 });
  await retrieve();
  const take = receipts.getByRole("button", { name: "4 übernehmen" });
  await expect(take).toBeEnabled();
  await receipts.setViewportSize({ width: 320, height: 800 });
  expect(await receipts.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await receipts.setViewportSize({ width: 390, height: 844 });
  await expect(receipts.getByText("Profil gespeichert.", { exact: true })).toHaveCount(0);
  await capturePrMedia(receipts, "receipts-compare-mobile");
  await take.click();
  await expect(receipts.getByText("Fertig", { exact: true })).toBeVisible();
  await receipts.close();
  await backToChat();
  await expect(frame.getByText("4 übernommen")).toBeVisible();
  await remount("get_bescheinigungen");
  await expect(refreshFailed).toBeVisible();
  await expect(control("Bei ELSTER abrufen")).toBeVisible();
  await remount();
  await expect(frame.getByText("4 übernommen")).toBeVisible();
  await expect(refreshFailed).toHaveCount(0);
  await expect(frame.getByText("48.600,75 €")).toBeVisible();
  await expect(frame.getByText("6.240,00 €")).toBeVisible();
  await expect(control("Erneut abrufen")).toBeVisible();
  await fit(390);
  await capturePrMedia(page, "receipts-mobile");
  await fit(552);
  await capturePrMedia(page, "receipts-desktop");
  await show("get_bescheinigungen", year, true);
  await fit(320);
  await capturePrMedia(page, "receipts-dark");

  await callTool("update_year_angaben", { jahr, beruf: "Mockfehler" });
  await show("get_year_status", { jahr });
  await expect(frame.getByText("Noch nicht geprüft")).toBeVisible();
  expect(await callTool("validate_year", { jahr })).toMatchObject({ valid: false });
  await remount();
  await expect(frame.getByText("Fehler gefunden")).toBeVisible();
  dropReply = "get_year_status";
  await backToChat();
  await expect(refreshFailed).toBeVisible();
  await expect(frame.getByText("Fehler gefunden")).toBeVisible();
  await callTool("update_year_angaben", { jahr, beruf: "Softwareentwickler" });
  await backToChat();
  await expect(frame.getByText("Nicht mehr aktuell")).toBeVisible();
  expect(await callTool("validate_year", { jahr })).toMatchObject({ valid: true });
  await remount("get_year_status");
  await expect(refreshFailed).toBeVisible();
  await expect(editYear).toHaveCount(0);
  await expect(frame.getByText("Noch nicht geprüft")).toBeVisible();
  await remount();
  await expect(frame.getByText("Keine Fehler")).toBeVisible();
  await expect(refreshFailed).toHaveCount(0);

  await test.step("Review and save only selected annual answers", async () => {
    const target = { jahr: 2023 };
    const before = calls.length;
    await callTool("update_year_angaben", {
      jahr: target.jahr - 1,
      beruf: "Entwicklung",
      verlust: { vortrag_festgestellt: true },
      antraege: { verlustfeststellung: true },
    });
    await callTool("add_entry", { ...target, kind: "lstb", titel: "Lohn", herkunft: "beleg", payload: wage });
    await callTool("add_entry", {
      ...target,
      kind: "kap.ohne_abzug",
      titel: "Zinsen",
      herkunft: "beleg",
      payload: { quelle_label: "Broker", inland: false, ertraege_cent: 5000 },
    });
    await show("get_year_status", target);
    await expect(frame.getByText("0 von 5", { exact: true })).toBeVisible();
    await control("Offene Angaben klären").click();
    const job = frame.getByRole("textbox", { name: "Beruf" });
    const allowance = (answer: "Ja" | "Nein") => option(/ELStAM/, answer);
    const loss = (answer: "Ja" | "Nein") => option(/Verlustvortrag laut/, answer);
    const tax = (answer: "Ja" | "Nein") => option(/Steuerabzug/, answer);
    const done = frame.getByRole("img", { name: "Erledigt" });
    await expect(job).toHaveValue("");
    await expect(frame.getByRole("radiogroup")).toHaveCount(10);
    await expect(frame.getByRole("radio", { checked: false })).toHaveCount(20);
    await expect(control(/Antwort zurücknehmen/)).toHaveCount(0);
    await expect(check).toBeDisabled();
    await expect(tax("Ja")).toBeDisabled();
    await expect(tax("Nein")).toBeEnabled();
    await expect(question(/Steuerabzug/)).toHaveAccessibleDescription(/brauchst du eine Jahressteuerbescheinigung/);
    await fit(552);
    await expectAlignedAnswers(frame, true);
    await capturePrMedia(page, "year-questions-wide");
    await fit(320);
    await expectAlignedAnswers(frame, false);
    const header = frame.getByRole("heading", { name: "Jahresangaben 2023" });
    const progress = frame.getByRole("status", { name: "Beantwortete Bereiche" });
    await expect(progress).toHaveText("0 von 5");
    expect(await header.evaluate(fitsOneLine)).toBe(true);
    expect(await progress.evaluate(fitsOneLine)).toBe(true);
    await capturePrMedia(page, "year-questions");
    const info = frame.getByRole("button", { name: /Hinweis zu .*ELStAM/ });
    await info.click();
    await expect(frame.getByText(/Prüfe .*Lohnabrechnung/)).toBeVisible();
    await expect(question(/ELStAM/).getByRole("radio", { checked: true })).toHaveCount(0);
    await info.click();
    await control("Übernehmen").click();
    await expect(job).toHaveValue("Entwicklung");
    await allowance("Nein").check();
    await expect(done).toHaveCount(1);
    await loss("Ja").check();
    await option(/Sparzulage/, "Ja").check();
    await expect(progress).toHaveText("2 von 5");
    await control(/Weitere Anträge.*Rest trifft nicht zu/).click();
    await expect(progress).toHaveText("3 von 5");
    await expect(done).toHaveCount(2);
    await expect(option(/Sparzulage/, "Ja")).toBeChecked();
    await expect(option(/Kirchensteuer/, "Nein")).toBeChecked();
    await expect(option(/Kirchensteuer/, "Nein")).toBeFocused();
    await control(/Antwort zurücknehmen.*Kirchensteuer/).click();
    await expect(progress).toHaveText("2 von 5");
    await expect(option(/Sparzulage/, "Ja")).toBeChecked();
    await backToChat();
    await check.click();
    await expect(changes).toHaveText([
      "BerufOffen → Entwicklung",
      "ELStAM-Freibetrag eingetragen?Offen → Nein",
      "Verlustvortrag laut Bescheid?Offen → Ja",
      "Arbeitnehmer-SparzulageOffen → Ja",
    ]);
    await control("Zurück").click();
    await expect(job).toHaveValue("Entwicklung");
    await control(/Antwort zurücknehmen.*Verlustvortrag laut/).click();
    await check.click();
    await expect(frame.getByText(/Verlustvortrag/)).toHaveCount(0);
    expect(calls.slice(before)).not.toContain("update_year_angaben");
    await fit(320);
    await capturePrMedia(page, "year-confirm");
    await save.click();
    await expect(frame.getByRole("status")).toHaveText("Jahresangaben gespeichert.");
    await expect(page.locator("body")).toHaveAttribute("data-change", /Jahresangaben.*get_year_status/);
    await expect(page.locator("body")).not.toHaveAttribute("data-change", /Entwicklung/);
    expect(calls.slice(before).filter((name) => name === "update_year_angaben")).toHaveLength(1);
    expect(await savedPatch()).toEqual({
      ...target,
      beruf: "Entwicklung",
      elstam_freibetrag: false,
      antraege: { spar_zulage: true },
    });
    await expect(frame.getByText(/Noch offen .*Verluste/)).toBeVisible();
    await expect(frame.getByText("2 von 5", { exact: true })).toBeVisible();
    await show("get_year_status", target, true);
    await editYear.click();
    await fit(390);
    await capturePrMedia(page, "year-questions-dark");
    await expect(allowance("Nein")).toBeChecked();
    await expect(option(/Sparzulage/, "Ja")).toBeChecked();
    await loss("Nein").check();
    await control(/Antwort zurücknehmen.*ELStAM/).click();
    await check.click();
    await expect(changes).toHaveText([
      "ELStAM-Freibetrag eingetragen?Nein → Offen",
      "Verlustvortrag laut Bescheid?Offen → Nein",
    ]);
    await save.click();
    await expect(frame.getByText(/Noch offen .*ELStAM-Freibetrag/)).toBeVisible();
    expect(await savedPatch()).toEqual({
      ...target,
      verlust: { vortrag_festgestellt: false },
      zuruecknehmen: ["elstam_freibetrag"],
    });
    await editYear.click();
    await job.fill("Buchhaltung");
    await control("Abbrechen").click();
    await editYear.click();
    await expect(job).toHaveValue("Entwicklung");
    await expect(loss("Nein")).toBeChecked();
    await option(/Kirchensteuer/, "Nein").check();
    await expect(progress).toHaveText("2 von 5");
    await control(/Antwort zurücknehmen.*Kirchensteuer/).click();
    await expect(check).toBeDisabled();
    const unusedAllowance = frame.getByRole("textbox", { name: /^Pauschbetrag/ });
    const excluded = control(/^Pauschbetrag.*Trifft nicht zu/);
    await unusedAllowance.fill("abc");
    await expect(unusedAllowance).toHaveAttribute("aria-invalid", "true");
    await expect(check).toBeDisabled();
    await unusedAllowance.fill("0");
    await check.click();
    await expect(changes).toHaveText(["Pauschbetrag für übrige Erträge (€)Offen → 0,00 €"]);
    await save.click();
    await expect(frame.getByRole("status")).toHaveText("Jahresangaben gespeichert.");
    expect(await savedPatch()).toEqual({ ...target, kap: { sparer_pb_nicht_erklaert_cent: 0 } });
    await editYear.click();
    await expect(unusedAllowance).toHaveValue("0,00");
    await excluded.click();
    await expect(unusedAllowance).toHaveValue("");
    await expect(excluded).toHaveAttribute("aria-pressed", "true");
    await check.click();
    await expect(changes).toHaveText(["Pauschbetrag für übrige Erträge (€)0,00 € → Trifft nicht zu"]);
    await save.click();
    await expect(frame.getByRole("status")).toHaveText("Jahresangaben gespeichert.");
    expect(await savedPatch()).toEqual({ ...target, kap: { sparer_pb_nicht_erklaert_cent: null } });
    await editYear.click();
    await expect(excluded).toHaveAttribute("aria-pressed", "true");
    await excluded.click();
    await check.click();
    await expect(changes).toHaveText(["Pauschbetrag für übrige Erträge (€)Trifft nicht zu → Offen"]);
    await save.click();
    await expect(frame.getByRole("status")).toHaveText("Jahresangaben gespeichert.");
    expect(await savedPatch()).toEqual({ ...target, zuruecknehmen: ["kap.sparer_pb_nicht_erklaert_cent"] });
    await callTool("add_entry", {
      ...target,
      kind: "kap.bescheinigung",
      titel: "Jahressteuerbescheinigung",
      herkunft: "beleg",
      payload: {
        institut_label: "Bank",
        ertraege_cent: 120_000,
        aktien_gewinn_cent: 0,
        verlustbescheinigung_aktien_cent: 0,
        verlustbescheinigung_sonst_cent: 0,
        sparer_pb_cent: 100_000,
        kapest_cent: 5_000,
        soli_cent: 275,
        kist_cent: 0,
      },
    });
    await show("get_year_status", target);
    await editYear.click();
    await expect(control(/Anlage KAP.*trifft/)).toHaveCount(0);
    await tax("Nein").check();
    await option(/Günstigerprüfung/, "Nein").check();
    await excluded.click();
    await expect(frame.getByRole("img", { name: "Angaben prüfen" })).toBeVisible();
    await expect(frame.getByText("Wähle eine Prüfung für die Anlage KAP.")).toBeVisible();
    await fit(320);
    await capturePrMedia(page, "year-kap-check-missing");
    await excluded.click();
    await control(/Antwort zurücknehmen.*Günstigerprüfung/).click();
    await tax("Ja").check();
    await expect(frame.getByText("Wähle eine Prüfung für die Anlage KAP.")).toHaveCount(0);
    await allowance("Nein").check();
    await check.click();
    await save.click();
    await expect(control("Offene Angaben klären")).toBeVisible();
    expect(await savedPatch()).toEqual({ ...target, elstam_freibetrag: false, kap: { ueberpruefung: true } });
    await editYear.click();
    await control(/Anlage KAP.*Rest trifft nicht zu/).click();
    await control(/Verluste.*Rest trifft nicht zu/).click();
    await control(/Weitere Anträge.*Rest trifft nicht zu/).click();
    await expect(tax("Ja")).toBeChecked();
    await expect(progress).toHaveText("5 von 5");
    await expect(done).toHaveCount(4);
    await option(/Günstigerprüfung/, "Ja").check();
    await unusedAllowance.fill("100");
    await expect(progress).toHaveText("4 von 5");
    await expect(done).toHaveCount(3);
    await expect(frame.getByText(/Bei Günstigerprüfung muss/)).toBeVisible();
    await excluded.click();
    await option(/Günstigerprüfung/, "Nein").check();
    await expect(progress).toHaveText("5 von 5");
    await fit(320);
    await capturePrMedia(page, "year-answers");
    await check.click();
    await expect(changes).toHaveText([
      "GünstigerprüfungOffen → Nein",
      "Pauschbetrag für übrige Erträge (€)Offen → Trifft nicht zu",
      "Verlustvortrag feststellenOffen → Nein",
      "Rücktragsverzicht (allgemein)Offen → Nein",
      "Rücktragsverzicht (Leistungen)Offen → Nein",
      "Rücktragsverzicht (Verkäufe)Offen → Nein",
      "Kirchensteuer (KAP)Offen → Nein",
    ]);
    await fit(320);
    await capturePrMedia(page, "year-confirm-all");
    await save.click();
    await expect(control("Jahresangaben bearbeiten")).toBeVisible();
    await expect(frame.getByText("5 von 5", { exact: true })).toBeVisible();
    await expect(frame.getByText(/Noch offen/)).toHaveCount(0);
    await fit(320);
    await capturePrMedia(page, "year-complete");
    expect(await callTool("get_year_status", target)).toMatchObject({
      jahrescheck: { offen: [] },
      angaben: { antraege: { spar_zulage: true, kist_kap: false }, kap: { ueberpruefung: true } },
    });
    await show("get_year_status", target, false, false);
    await expect(editYear).toHaveCount(0);

    await show("get_year_status", { jahr: target.jahr - 1 });
    await editYear.click();
    await expect(loss("Ja")).toBeChecked();
    await control(/Antwort zurücknehmen.*Verlustvortrag laut/).click();
    await control(/Verluste.*Rest trifft nicht zu/).click();
    await expect(loss("Nein")).toBeChecked();
    await expect(option(/Verlustvortrag feststellen/, "Ja")).toBeChecked();
    await check.click();
    await expect(changes.first()).toHaveText("Verlustvortrag laut Bescheid?Ja → Nein");
    await expect(changes).toHaveCount(4);
    await control("Entwurf speichern").click();
    await expect(frame.getByRole("status")).toHaveText("Jahresangaben gespeichert.");
    expect(JSON.parse((await page.locator("body").getAttribute("data-patch"))!)).toMatchObject({
      verlust: { vortrag_festgestellt: false },
    });
  });
}
