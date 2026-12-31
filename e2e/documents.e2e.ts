import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { login } from "./login";
import { capturePrMedia } from "./pr-media";

test("lädt einen Beleg hoch, ordnet ihn im Inspector zu und lädt ihn byte-identisch herunter", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto("/app/belege?jahr=2023");

  const filename = "Beleg für das Testarchiv.pdf";
  const title = "Beleg für das Testarchiv";
  const pdf = Buffer.from(`%PDF-1.7\n${crypto.randomUUID()}\n%%EOF`);
  const dropzone = page.getByRole("region", { name: "Belegdatei ablegen oder auswählen" });
  async function upload() {
    await dropzone.getByLabel("Datenklasse").selectOption("B");
    const chooser = page.waitForEvent("filechooser");
    await dropzone.getByRole("button", { name: "Datei auswählen" }).click();
    await (await chooser).setFiles({ name: filename, mimeType: "application/pdf", buffer: pdf });
  }

  await upload();
  const status = page.getByRole("status").filter({ hasText: filename });
  await expect(status).toContainText("hochgeladen.");
  const looseRow = page.getByRole("row").filter({ hasText: filename });
  await expect(looseRow).toContainText("Noch ohne Eintrag");
  await expect(looseRow).toContainText("Vertraulich (B)");
  await page.getByRole("link", { name: /^Ohne Eintrag \(\d+\)$/ }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2023&filter=ohne-eintrag");
  await expect(looseRow).toBeVisible();

  await status.getByRole("button", { name: "Ansehen & zuordnen →" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByRole("heading", { name: filename })).toBeVisible();
  const preview = editor.getByRole("region", { name: `Vorschau von ${filename}` });
  await expect(preview.getByRole("alert")).toContainText("herunterladen");
  await expect(editor.getByRole("combobox", { name: /Belegdatei/ })).toHaveCount(0);
  await expect(editor.getByLabel("Herkunft")).toHaveValue("beleg");
  await editor.getByLabel("Titel", { exact: true }).fill(title);
  await editor.getByRole("tab", { name: "Bestehendem Eintrag zuordnen" }).click();
  await page.keyboard.press("Control+Enter");
  await expect(editor.getByRole("checkbox", { name: "Nur ohne Belegdatei" })).toBeChecked();
  await capturePrMedia(page, "inspector-zuordnen");
  await editor.getByRole("tab", { name: "Neuen Eintrag anlegen" }).click();
  await expect(editor.getByLabel("Titel", { exact: true })).toHaveValue(title);
  await capturePrMedia(page, "inspector-neuer-eintrag");
  await editor.getByRole("button", { name: "Fertig" }).click();
  await expect(editor).toBeHidden();
  await expect(page).toHaveURL("/app/belege?jahr=2023&filter=ohne-eintrag");
  await expect(looseRow).toHaveCount(0);

  await page.goto("/app/belege?jahr=2023");
  const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: `${title} bearbeiten` }) });
  await expect(row).toContainText(filename);
  await capturePrMedia(page, "belegliste-vereint");
  await row.getByRole("button", { name: `${title} bearbeiten` }).click();
  await expect(preview.getByRole("alert")).toBeVisible();
  await capturePrMedia(page, "inspector-eintrag");
  const downloadEvent = page.waitForEvent("download");
  await editor.getByRole("link", { name: `${filename} herunterladen` }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await readFile(await download.path())).toEqual(pdf);
  await editor.getByRole("button", { name: "Schließen", exact: true }).click();

  await upload();
  const duplicate = page.getByRole("status").filter({ hasText: "Diese Datei ist bereits" });
  await expect(duplicate.getByRole("link", { name: `${title} · 2023` })).toBeVisible();

  await page.getByRole("button", { name: "Eintrag erfassen" }).click();
  const reuse = editor.getByRole("button", { name: `${filename} zuordnen` });
  await expect(reuse).toBeHidden();
  await editor.getByText("Bereits verknüpfte Belege").click();
  await expect(reuse).toBeVisible();
  await capturePrMedia(page, "inspector-beleg-wiederverwenden");
  await reuse.click();
  await editor.getByLabel("Titel", { exact: true }).fill("Zweiter Eintrag");
  await editor.getByRole("button", { name: "Fertig" }).click();
  await expect(editor).toBeHidden();
  await expect(looseRow).toHaveCount(2);
  await expect(row).toContainText(filename);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Zweiter Eintrag löschen" }).click();
  await expect(looseRow).toHaveCount(1);

  await row.getByRole("button", { name: `${title} bearbeiten` }).click();
  await editor.getByRole("button", { name: "Trennen" }).click();
  await expect(editor.getByRole("heading", { name: "Belegdatei fehlt" })).toBeVisible();
  await expect(editor.getByRole("button", { name: "Nächster Beleg", exact: true })).toBeDisabled();
  await editor.getByRole("button", { name: "Fertig" }).click();
  await expect(editor).toBeHidden();
  await expect(row).toContainText("Belegdatei fehlt");
  await page.getByRole("link", { name: /^Belegdatei fehlt \(\d+\)$/ }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2023&filter=belegdatei-fehlt");
  await expect(row).toBeVisible();
  await expect(looseRow).toHaveCount(0);
  await page.getByRole("link", { name: /^Belegdatei fehlt \(\d+\)$/ }).click();
  await expect(page).toHaveURL("/app/belege?jahr=2023");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `${filename} löschen` }).click();
  await expect(looseRow).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: `${title} löschen` }).click();
  await expect(row).toHaveCount(0);
});

test("behält den Entwurf, wenn der PDF-Viewer nach einem Deploy fehlt", async ({ page }) => {
  await login(page);
  const response = await page.request.post("/api/v1/documents", {
    multipart: {
      klasse: "C",
      file: { name: "Alter-Tab.pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF"), mimeType: "application/pdf" },
    },
  });
  expect(response.ok()).toBe(true);
  const { id } = (await response.json()).document;
  try {
    await page.goto("/app/belege?jahr=2023&filter=ohne-eintrag");
    const open = page.getByRole("button", { name: "Alter-Tab.pdf ansehen und zuordnen" });
    await expect(open).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.route("**/_next/static/chunks/**", (route) => route.fulfill({ status: 404 }));
    await open.click();
    await expect(page.getByRole("region", { name: "Vorschau von Alter-Tab.pdf" }).getByRole("alert")).toContainText(
      "herunterladen",
    );
    const title = page.getByRole("dialog").getByLabel("Titel", { exact: true });
    await title.fill("Entwurf");
    await expect(title).toHaveValue("Entwurf");
  } finally {
    await page.request.delete(`/api/v1/documents/${id}`);
  }
});

for (const width of [320, 390, 1440]) {
  test.describe(`PDF bei ${width} px`, () => {
    test.use({ viewport: { width, height: width === 320 ? 640 : 900 }, hasTouch: width < 500 });
    test("zeigt alle Seiten auf voller Breite und erhält den Entwurf", async ({ page }) => {
      await login(page);
      const ids: string[] = [];
      async function upload(name: string, buffer: Buffer) {
        const response = await page.request.post("/api/v1/documents", {
          multipart: { klasse: "B", file: { name, buffer, mimeType: "application/pdf" } },
        });
        expect(response.ok()).toBe(true);
        ids.push((await response.json()).document.id);
      }
      try {
        await upload("Defekt.pdf", Buffer.from("%PDF-1.7\n%%EOF"));
        await upload("Seitenprobe.pdf", await readFile(new URL("./seitenprobe.pdf", import.meta.url)));
        await page.goto("/app/belege?jahr=2023&filter=ohne-eintrag");
        const origin = new URL(page.url()).origin;
        const external = new Set<string>();
        page.context().on("request", (request) => {
          const url = new URL(request.url());
          if (url.protocol.startsWith("http") && url.origin !== origin) external.add(url.origin);
        });
        await page.getByRole("button", { name: "Seitenprobe.pdf ansehen und zuordnen" }).click();
        const preview = page.getByRole("region", { name: "Vorschau von Seitenprobe.pdf" });
        const next = preview.getByRole("button", { name: "Nächste Seite" });
        const first = preview.getByRole("button", { name: "1 / 3" });
        await expect(first).toBeVisible();
        await next.press("Alt+ArrowDown");
        await expect(first).toBeVisible();
        const switcher = page.getByRole("group", { name: "Beleg wechseln" });
        await switcher.getByRole("button", { name: /Nächster Beleg/ }).click();
        await expect(page.getByRole("heading", { name: "Defekt.pdf" })).toBeVisible();
        await switcher.getByRole("button", { name: /Vorheriger Beleg/ }).click();

        const title = page.getByRole("dialog").getByLabel("Titel", { exact: true });
        await title.fill("Entwurf");
        await title.press("PageDown");
        const fit = preview.getByRole("button", { name: "Seitenbreite" });
        await preview.scrollIntoViewIfNeeded();
        await expect(first).toBeVisible();
        await expect(preview).toBeInViewport({ ratio: 0.99 });
        const images = preview.locator('img[src^="blob:"]');
        const paper = images.first();
        await expect(paper).toBeVisible();
        const pageWidth = () => paper.evaluate((image) => image.clientWidth);
        const fitWidth = await pageWidth();
        const scrollbar = preview.getByRole("scrollbar");
        const viewport = await scrollbar.evaluate((bar) => {
          const { top, bottom } = bar.getBoundingClientRect();
          return { top, bottom };
        });
        const firstPage = await paper.evaluate((image) => {
          const { top, bottom, height } = image.getBoundingClientRect();
          return { top, bottom, height };
        });
        const pageInset = firstPage.top - viewport.top;
        const scroll = firstPage.bottom - viewport.bottom;

        async function checkFooter(number: number, rgb: number[]) {
          await expect(preview.getByRole("button", { name: `${number} / 3` })).toBeVisible();
          await preview.hover();
          await expect
            .poll(async () => {
              const viewportTop = await scrollbar.evaluate((bar) => bar.getBoundingClientRect().top);
              return images.evaluateAll(
                (elements, { height, index, top }) => {
                  const fullPages = elements
                    .map((image) => image.getBoundingClientRect())
                    .filter((bounds) => bounds.height === height);
                  const bounds = fullPages[index];
                  return bounds && bounds.top - top;
                },
                { height: firstPage.height, index: number - 1, top: viewportTop },
              );
            }, `Page ${number} aligned with the viewport`)
            .toBe(pageInset);
          await page.mouse.wheel(0, scroll);
          await expect
            .poll(async () => {
              const screenshot = await preview.screenshot();
              return page.evaluate(
                async ({ png, color }) => {
                  const image = new Image();
                  image.src = "data:image/png;base64," + png;
                  await image.decode();
                  const { width: w, height: h } = image;
                  const context = new OffscreenCanvas(w, h).getContext("2d")!;
                  context.drawImage(image, 0, 0);
                  const pixels = context.getImageData(0, 0, w, h).data;
                  // INVARIANT: Each footer spans 90% of the paper in its own color.
                  for (let y = Math.floor(h / 2); y < h; y++) {
                    const matches = (x: number) =>
                      color.every(
                        (channel, i) => Math.abs(pixels[(y * w + Math.round(w * x)) * 4 + i]! - channel) < 12,
                      );
                    if (matches(0.08) && matches(0.92) && !matches(0.03) && !matches(0.97)) return true;
                  }
                  return false;
                },
                { png: screenshot.toString("base64"), color: rgb },
              );
            }, `Both ends of footer ${number}`)
            .toBe(true);
          if (process.env.CAPTURE_PR_MEDIA === "1") {
            if (number !== 2) await capturePrMedia(page, `pdf-${width}-seite-${number}`, "viewport");
            // WHY: Keep each footer readable in the recording.
            await page.waitForTimeout(1000);
          }
        }
        await checkFooter(1, [15, 66, 153]);
        await next.click();
        await checkFooter(2, [191, 56, 5]);
        await next.click();
        await checkFooter(3, [8, 102, 64]);
        await preview.getByRole("button", { name: "Vorherige Seite" }).click();
        await expect(preview.getByRole("button", { name: "2 / 3" })).toBeVisible();
        await preview.getByRole("button", { name: "Vergrößern" }).click();
        await expect.poll(pageWidth).toBeGreaterThan(fitWidth);
        const enlarged = await pageWidth();
        await preview.getByRole("button", { name: "Verkleinern" }).click();
        await expect.poll(pageWidth).toBeLessThan(enlarged);
        await fit.click();
        await expect.poll(pageWidth).toBe(fitWidth);
        await fit.press("Control+Enter");
        await expect(page.getByRole("heading", { name: "Seitenprobe.pdf" })).toBeVisible();
        await title.click();
        await expect(title).toHaveValue("Entwurf");
        expect([...external]).toEqual([]);
      } finally {
        await Promise.all(ids.map((id) => page.request.delete(`/api/v1/documents/${id}`)));
      }
    });
  });
}
