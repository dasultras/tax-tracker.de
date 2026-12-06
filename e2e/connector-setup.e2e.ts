import { expect, test } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

test("opens the Claude setup with the MCP URL and guides ChatGPT setup", async ({ baseURL, page }) => {
  const browserUrl = new URL("/", baseURL);
  browserUrl.hostname = "127.0.0.1";
  await page.goto(browserUrl.href);

  const hero = page.getByRole("region", { name: "Tax-Tracker." });
  const claudeLink = await hero.getByRole("link", { name: "Claude" }).getAttribute("href");
  const claudeSetup = new URL(claudeLink ?? "", page.url());
  const publicOrigin = new URL(process.env.BETTER_AUTH_URL ?? process.env.WEB_ORIGIN ?? baseURL ?? "").origin;
  const mcpUrl = new URL("/mcp", publicOrigin).href;
  expect(claudeSetup.origin + claudeSetup.pathname).toBe("https://claude.ai/customize/connectors");
  expect(claudeSetup.searchParams.get("modal")).toBe("add-custom-connector");
  expect(claudeSetup.searchParams.get("connectorName")).toBe("Tax-Tracker");
  expect(claudeSetup.searchParams.get("connectorUrl")).toBe(mcpUrl);

  await hero.getByRole("link", { name: "ChatGPT" }).click();
  await expect(page).toHaveURL(new URL("#public-server", browserUrl).href);

  const setup = page.getByRole("region", { name: "In 3 Schritten verbunden." });
  await expect(setup.getByRole("link", { name: "Zu Claude hinzufügen" })).toHaveAttribute("href", claudeSetup.href);
  await expect(setup.getByRole("link", { name: "ChatGPT-Plugins öffnen" })).toHaveAttribute(
    "href",
    "https://chatgpt.com/plugins",
  );
  await expect(setup.getByText(mcpUrl, { exact: true })).toBeVisible();
  await capturePrMedia(page, "connector-setup");

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: browserUrl.origin });
  const copyButton = setup.getByRole("button", { name: "Connector-Adresse kopieren" });
  await copyButton.click();
  await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe(mcpUrl);
});
