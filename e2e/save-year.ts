import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test";

export async function expectAlignedAnswers(form: Locator | FrameLocator, wide: boolean) {
  const rows = await form.getByRole("radiogroup").evaluateAll((groups) =>
    groups.map((group) => {
      const row = group.parentElement!;
      const box = row.getBoundingClientRect();
      const label = row.previousElementSibling!.getBoundingClientRect();
      const yes = group.children[0]!.getBoundingClientRect();
      const no = group.children[1]!.getBoundingClientRect();
      const undo = row.querySelector("button:not([hidden])")?.getBoundingClientRect();
      return {
        edges: [box.left, yes.left, no.left, no.right, box.right].map(Math.round).join("/"),
        width: Math.round(box.width),
        beside: label.right <= box.left,
        sameEdges: Math.abs(label.left - box.left) < 1,
        height: Math.min(yes.height, no.height),
        spread: Math.abs(yes.width - no.width),
        gap: no.left - yes.right,
        undo: undo && [undo.left - no.right, undo.width, undo.height, undo.top - no.top],
      };
    }),
  );
  expect(new Set(rows.map(({ edges }) => edges)).size).toBe(1);
  for (const row of rows) {
    expect(row.beside).toBe(wide);
    expect(row.sameEdges).toBe(!wide);
    if (wide) expect(row.width).toBe(248);
    expect(row.height).toBeGreaterThanOrEqual(44);
    expect(row.spread).toBeLessThan(1);
    expect(row.gap).toBe(4);
    if (row.undo) expect(row.undo).toEqual([8, 44, 44, 0]);
  }
}

export async function saveYear(page: Page, changes?: string[]) {
  await page.getByRole("button", { name: "Änderungen prüfen" }).click();
  const review = page.getByRole("alertdialog", { name: /^Änderungen/ });
  if (changes) await expect(review.getByRole("listitem")).toHaveText(changes);
  await review.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.getByText("Jahresangaben gespeichert.")).toBeVisible();
}
