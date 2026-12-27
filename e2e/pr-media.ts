import { type Page, test } from "@playwright/test";

export async function capturePrMedia(page: Page, name: string, area: "page" | "viewport" = "page") {
  if (process.env.CAPTURE_PR_MEDIA !== "1") return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error("PR media names must use kebab-case");

  await page.screenshot({
    path: test.info().outputPath(`pr-media-${name}.png`),
    caret: "initial",
    animations: "disabled",
    style: "nextjs-portal { display: none; }",
    fullPage: area === "page",
  });
}
