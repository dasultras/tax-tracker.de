import { expect, test } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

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

  await expect(hero).not.toContainText("ELSTER geplant");
  await capturePrMedia(page, "landing-home");
  await page.getByRole("button", { name: /Arbeitsmittel/ }).click();
  await expect(page.getByText("get_entry_schema · add_entry", { exact: true })).toBeVisible();
  await expect(page.locator("#ablauf")).toBeVisible();
  const setup = page.getByRole("region", { name: "In 2 Schritten verbunden." });
  await expect(setup.getByRole("heading", { name: "Connector eintragen" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Anmelden & freigeben" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Zertifikat hochladen" })).toHaveCount(0);
  await expect(setup.getByText(mcpUrl, { exact: true })).toBeVisible();
  await expect(setup.getByRole("button", { name: "Andere KI" })).toBeVisible();
  await expect(setup.getByRole("link", { name: "Web-App" })).toHaveAttribute("href", "/app/zertifikate");

  const chatGptToggle = setup.getByRole("button", { name: "ChatGPT-Anleitung" });
  const copyAndOpenLink = setup.getByRole("link", { name: "Adresse kopieren & ChatGPT öffnen" });
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();

  await hero.getByRole("link", { name: "ChatGPT" }).click();
  await expect(page).toHaveURL(new URL("#public-server", browserUrl).href);
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "true");
  await expect(setup.getByText(/Benutzerdefinierten MCP-Server hinzufügen/)).toBeVisible();
  await expect(setup.getByText(/Als Plugin erstellen/)).toBeVisible();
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

  await page.getByRole("button", { name: "Welche Formulare kann ich mit ELSTER übermitteln?" }).click();
  await expect(page.getByText(/ESt 1 A.*ERiC.*PDF-Vorschau.*Testübermittlung.*Produktiv-Release/)).toBeVisible();
  await page.getByRole("button", { name: "Wer betreibt den Server?" }).click();
  await expect(page.getByText(/selbst mit Docker Compose.*Hosting.*offen/)).toBeVisible();
});
