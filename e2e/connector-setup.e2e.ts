import { expect, type Locator, test } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

async function relativeY(container: Locator, target: Locator): Promise<number> {
  const [containerBox, targetBox] = await Promise.all([container.boundingBox(), target.boundingBox()]);
  if (!containerBox || !targetBox) throw new Error("Expected bounding boxes to be present");
  return targetBox.y - containerBox.y;
}

test("opens the Claude setup with the MCP URL and guides ChatGPT and generic MCP setup", async ({ baseURL, page }) => {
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

  const setup = page.getByRole("region", { name: "In 3 Schritten verbunden." });
  await expect(setup.getByRole("heading", { name: "Connector eintragen" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Zertifikat hochladen" })).toBeVisible();
  await expect(setup.getByText(mcpUrl, { exact: true })).toBeVisible();
  await expect(setup.getByRole("button", { name: "Andere KI" })).toBeVisible();
  await expect(setup.getByRole("link", { name: "In der Web-App" })).toHaveAttribute("href", "/app/zertifikate");

  const cert = setup.getByText("elster_zertifikat_2025.pfx");
  const certOffsetBefore = await relativeY(setup, cert);

  const chatGptToggle = setup.getByRole("button", { name: "ChatGPT-Anleitung" });
  const copyAndOpenLink = setup.getByRole("link", { name: "Adresse kopieren & ChatGPT öffnen" });
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();

  await hero.getByRole("link", { name: "ChatGPT" }).click();
  await expect(page).toHaveURL(new URL("#public-server", browserUrl).href);
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "true");
  await expect(setup.getByText(/Benutzerdefinierten MCP-Server hinzufügen/)).toBeVisible();
  await expect(setup.getByText(/Als Plugin erstellen/)).toBeVisible();
  expect(await relativeY(setup, cert)).toBe(certOffsetBefore);
  await expect(copyAndOpenLink).toBeVisible();
  await expect(copyAndOpenLink).toHaveAttribute("href", "https://chatgpt.com/plugins");
  await expect(setup.getByRole("link", { name: "Zu Claude hinzufügen" })).toHaveAttribute("href", claudeSetup.href);
  await capturePrMedia(page, "connector-setup");

  await chatGptToggle.click();
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();
  await capturePrMedia(page, "connector-setup-minimal");

  await setup.getByRole("button", { name: "Andere KI" }).click();
  await expect(setup.getByText(/MCP-Server/)).toBeVisible();
  await expect(setup.getByText(/den Rest erledigt der Browser/)).toBeVisible();
  await expect(setup.getByRole("button", { name: "Zurück" })).toBeVisible();
  await capturePrMedia(page, "connector-setup-other");
  await setup.getByRole("button", { name: "Zurück" }).click();
  await expect(setup.getByText(/den Rest erledigt der Browser/)).toBeHidden();
  await expect(setup.getByRole("button", { name: "Andere KI" })).toBeVisible();

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: browserUrl.origin });
  const copyButton = setup.getByRole("button", { name: "Connector-Adresse kopieren" });
  await copyButton.click();
  await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe(mcpUrl);

  await page.evaluate("navigator.clipboard.writeText('')");
  await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe("");
  await chatGptToggle.click();
  await page
    .context()
    .route("https://chatgpt.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>ChatGPT Plugins</body></html>" }),
    );
  const [popup] = await Promise.all([page.context().waitForEvent("page"), copyAndOpenLink.click()]);
  await popup.close();
  await page.bringToFront();
  await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe(mcpUrl);
});
