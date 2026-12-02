import type { Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const prMediaOutputDir = fileURLToPath(new URL("./pr-media-out/", import.meta.url));

export async function capturePrScreenshot(page: Page, name: string) {
  if (process.env.CAPTURE_PR_MEDIA !== "1") return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error("PR screenshot names must use kebab-case");

  await mkdir(prMediaOutputDir, { recursive: true });
  await page.screenshot({ path: join(prMediaOutputDir, `${name}.png`), animations: "disabled", fullPage: true });
}
