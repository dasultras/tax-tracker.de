import { expect, type Locator, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { login } from "./login";
import { capturePrMedia } from "./pr-media";

async function expectFits(dialog: Locator) {
  const overflow = await dialog.evaluate((root) => {
    const bounds = root.getBoundingClientRect();
    const controls = root.querySelectorAll(
      "form > div, fieldset, input, select, button, [role=tablist], [role=tabpanel]",
    );
    return [root, ...controls].flatMap((element) => {
      const { left, right, width } = element.getBoundingClientRect();
      if (!width || (left >= bounds.left && right <= bounds.right && element.scrollWidth <= element.clientWidth))
        return [];
      return [element.getAttribute("name") || element.textContent?.trim().slice(0, 40) || element.tagName];
    });
  });
  expect(overflow).toEqual([]);
}

for (const width of [320, 375, 390, 400, 430]) {
  test.describe(`Belegdialog bei ${width} px`, () => {
    const capture = width === 320 || width === 390;
    test.use({ viewport: { width, height: 800 }, hasTouch: true });

    test("zeigt Felder, Upload, Status und beide Reiter ohne seitliches Scrollen", async ({ page }) => {
      await login(page);
      const entries = "/api/v1/years/2023/entries";
      const entry = await page.request.post(entries, {
        data: { kind: "offen", titel: "Bürostuhl", herkunft: "nutzer", via: "web", payload: { betrag_cent: 24900 } },
      });
      expect(entry.ok()).toBe(true);
      const name = "Rechnung-Bueroausstattung-Dezember-2023.pdf";
      const buffer = await readFile(new URL("./seitenprobe.pdf", import.meta.url));
      const file = await page.request.post("/api/v1/documents", {
        multipart: { klasse: "B", file: { name, buffer, mimeType: "application/pdf" } },
      });
      expect(file.ok()).toBe(true);
      try {
        await page.goto("/app/belege?jahr=2023");
        if (process.env.CAPTURE_PR_MEDIA === "1")
          await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
        await page.getByRole("button", { name: "Bürostuhl bearbeiten" }).click();
        const dialog = page.getByRole("dialog");
        const amount = dialog.getByLabel("Betrag (€)");
        await amount.fill("259,00");
        await amount.blur();
        const picker = dialog.getByRole("button", { name: "Datei auswählen" });
        await dialog.getByText("Herkunft", { exact: true }).evaluate((label) => label.scrollIntoView());
        await expect(picker).toBeInViewport({ ratio: 1 });
        await expect(dialog.getByLabel("Datenklasse")).toBeInViewport({ ratio: 1 });
        await expectFits(dialog);
        await expect(amount).toHaveValue("259,00");
        if (capture) await capturePrMedia(page, `beleg-anhaengen-${width}`, "viewport");
        await dialog.getByRole("button", { name: "Verwerfen" }).click();
        await dialog.getByRole("button", { name: "Schließen", exact: true }).click();
        await page.getByRole("button", { name: `${name} ansehen und zuordnen` }).click();
        await expect(dialog.getByRole("heading", { name })).toBeVisible();
        const title = dialog.getByLabel("Titel", { exact: true });
        await title.fill("Schreibtisch");
        const assign = dialog.getByRole("tab", { name: "Zuordnen", exact: true });
        const create = dialog.getByRole("tab", { name: "Neu anlegen" });
        const status = dialog.getByText(/^Hochgeladen/);
        await expectFits(dialog);
        expect(await status.evaluate((badge) => badge.scrollHeight - badge.clientHeight)).toBeLessThanOrEqual(0);
        await assign.click();
        await expect(dialog.getByRole("searchbox")).toBeVisible();
        await expectFits(dialog);
        await create.click();
        await expect(title).toHaveValue("Schreibtisch");
        if (capture) await capturePrMedia(page, `beleg-zuordnen-${width}`, "viewport");
      } finally {
        await page.request.delete(`${entries}/${(await entry.json()).id}`);
        await page.request.delete(`/api/v1/documents/${(await file.json()).document.id}`);
      }
    });
  });
}
