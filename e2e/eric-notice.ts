import { expect, type Page } from "@playwright/test";
import { ERIC_NOTICE_VERSION, meSchema } from "../packages/shared/src/contracts/me";
import { login } from "./login";

export async function acknowledgeEricNotice(page: Page) {
  const me = await page.request.get("/api/v1/me");
  expect(me.ok()).toBe(true);
  const { id: accountId } = meSchema.parse(await me.json());
  const response = await page.request.put("/api/v1/me/eric-notice", {
    data: { accountId, version: ERIC_NOTICE_VERSION },
  });
  expect(response.status()).toBe(204);
}

export async function loginWithNotice(page: Page, user?: RegExp): Promise<void> {
  await login(page, user);
  await acknowledgeEricNotice(page);
}
