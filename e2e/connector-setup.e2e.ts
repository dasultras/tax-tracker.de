import { expect, type Locator, test } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

function sectionOffsetY(target: Locator): Promise<number> {
  return target.evaluate((element) => {
    const section = element.closest("section");
    if (!section) throw new Error("Expected a containing section");
    return element.getBoundingClientRect().top - section.getBoundingClientRect().top;
  });
}

test("guides connector setup without moving the other steps", async ({ baseURL, page, request }) => {
  const browserUrl = new URL("/", baseURL);
  browserUrl.hostname = "127.0.0.1";
  await page.goto(browserUrl.href);

  const hero = page.getByRole("region", { name: "Tax-Tracker." });
  const connectCta = hero.getByRole("link", { name: "Loslegen" });
  await expect(connectCta).toHaveAttribute("href", "#verbinden");

  const publicOrigin = new URL(process.env.BETTER_AUTH_URL ?? process.env.WEB_ORIGIN ?? baseURL ?? "").origin;
  const mcpUrl = new URL("/mcp", publicOrigin).href;

  const setup = page.getByRole("region", { name: "In 3 Schritten verbunden." });
  const claudeLink = await setup.getByRole("link", { name: "Zu Claude hinzufügen" }).getAttribute("href");
  const claudeSetup = new URL(claudeLink ?? "", page.url());
  expect(claudeSetup.origin + claudeSetup.pathname).toBe("https://claude.ai/customize/connectors");
  expect(claudeSetup.searchParams.get("modal")).toBe("add-custom-connector");
  expect(claudeSetup.searchParams.get("connectorName")).toBe("Tax-Tracker");
  expect(claudeSetup.searchParams.get("connectorUrl")).toBe(mcpUrl);
  await expect(setup.getByRole("heading", { name: "Connector eintragen" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Bei Tax-Tracker anmelden" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Zertifikat hochladen" })).toBeVisible();
  await expect(setup.getByText(mcpUrl, { exact: true })).toBeVisible();
  await expect(setup.getByRole("button", { name: "Andere KI" })).toBeVisible();
  await expect(setup.getByRole("link", { name: "In der Web-App" })).toHaveAttribute("href", "/app/zertifikate");
  await expect(setup.getByRole("link", { name: "Self-Hosting" })).toHaveAttribute("href", "#installation");

  await expect(page.locator("#installation ~ #verbinden")).toBeVisible();
  await capturePrMedia(page, "landing-home");
  await page.getByRole("button", { name: /Arbeitsmittel/ }).click();
  await expect(page.getByText("get_entry_schema · add_entry", { exact: true })).toBeVisible();
  await expect(page.locator("#ablauf")).toBeVisible();

  const response = await request.get("/get-started.md");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/markdown");
  const instructions = await response.text();
  expect(instructions).toContain(mcpUrl);
  expect(instructions).toContain("get_system_status");

  const google = setup.getByText("Mit Google anmelden", { exact: true });
  await expect(google).toBeVisible();
  await expect(setup.getByText("Mit ChatGPT anmelden", { exact: true })).toBeVisible();
  await expect(setup.getByText("Ohne Passwort · geplant")).toHaveCount(0);
  const loginOffsetBefore = await sectionOffsetY(google);
  const cert = setup.getByText("elster_zertifikat_2025.pfx");
  const certOffsetBefore = await sectionOffsetY(cert);

  const chatGptToggle = setup.getByRole("button", { name: "ChatGPT-Anleitung" });
  const copyAndOpenLink = setup.getByRole("link", { name: "Adresse kopieren & ChatGPT öffnen" });
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();

  await connectCta.click();
  await expect(page).toHaveURL(new URL("#verbinden", browserUrl).href);
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");

  await chatGptToggle.click();
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "true");
  await expect(setup.getByText(/Benutzerdefinierten MCP-Server hinzufügen/)).toBeVisible();
  await expect(setup.getByText(/Als Plugin erstellen/)).toBeVisible();
  expect(await sectionOffsetY(cert)).toBe(certOffsetBefore);
  await expect(copyAndOpenLink).toBeVisible();
  await expect(copyAndOpenLink).toHaveAttribute("href", "https://chatgpt.com/plugins");
  await capturePrMedia(page, "connector-setup");

  await chatGptToggle.click();
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();
  await capturePrMedia(page, "connector-setup-minimal");

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: browserUrl.origin });
  const otherToggle = setup.getByRole("button", { name: "Andere KI" });
  await otherToggle.click();
  await expect(otherToggle).toHaveAttribute("aria-pressed", "true");
  const prompt = `Lies ${publicOrigin}/get-started.md und richte den Tax-Tracker MCP-Server ein.`;
  await setup.getByRole("button", { name: "Setup-Prompt kopieren" }).click();
  await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe(prompt);
  await expect(setup.getByRole("link", { name: "Cursor" })).toHaveAttribute(
    "href",
    /^https:\/\/cursor\.com\/en\/install-mcp\?/,
  );
  await expect(setup.getByRole("link", { name: "VS Code" })).toHaveAttribute(
    "href",
    /^https:\/\/vscode\.dev\/redirect\?url=/,
  );
  await expect(setup.getByText(/MCP-Server \(OAuth\)/)).toBeVisible();
  expect(await sectionOffsetY(cert)).toBe(certOffsetBefore);
  expect(await sectionOffsetY(google)).toBe(loginOffsetBefore);
  await capturePrMedia(page, "connector-setup-other");
  await otherToggle.click();
  await expect(otherToggle).toHaveAttribute("aria-pressed", "false");
  await expect(setup.getByText(/MCP-Server \(OAuth\)/)).toBeHidden();

  const copyButton = setup.getByRole("button", { name: "Connector-Adresse kopieren" });
  await copyButton.click();
  await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe(mcpUrl);

  async function checkGuide(name: string, url: string, step: string) {
    await page.evaluate("navigator.clipboard.writeText('')");
    const toggle = setup.getByRole("button", { name: `${name}-Anleitung` });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(setup.getByRole("button", { pressed: true })).toHaveCount(1);
    await expect(setup.getByText(step)).toBeVisible();
    const link = setup.getByRole("link", { name: `Adresse kopieren & ${name} öffnen` });
    await expect(link).toHaveAttribute("href", url);
    await page.context().route(`${new URL(url).origin}/**`, (route) => route.fulfill({ body: name }));
    const [popup] = await Promise.all([page.context().waitForEvent("page"), link.click()]);
    await popup.close();
    await page.bringToFront();
    await expect.poll(() => page.evaluate<string>("navigator.clipboard.readText()")).toBe(mcpUrl);
    expect(await sectionOffsetY(cert)).toBe(certOffsetBefore);
    expect(await sectionOffsetY(google)).toBe(loginOffsetBefore);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  }

  await checkGuide("ChatGPT", "https://chatgpt.com/plugins", "Als Plugin erstellen");
  await checkGuide("Gemini", "https://gemini.google.com", "Verbundene Apps");
  await checkGuide("Perplexity", "https://www.perplexity.ai", "MCP-Connector");

  async function checkAnswer(name: string, detail: string) {
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("region", { name })).toContainText(detail);
  }
  await checkAnswer("Welche Formulare kann ich mit ELSTER übermitteln?", "Hersteller-ID");
  await checkAnswer("Wer betreibt den Server?", "Docker Compose");
});

test("führt aus der leeren Übersicht direkt zur Chat-Verbindung", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
  await page.getByRole("link", { name: "Chat verbinden" }).click();
  await expect(page).toHaveURL("/app/chat");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chat verbinden");
  await expect(page.getByRole("button", { name: "Connector-Adresse kopieren" })).toBeVisible();
  await expect(page.locator('a[href="#installation"]')).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Zugriff freigeben" })).toBeVisible();
  await expect(page.getByText("Mit Google anmelden")).toHaveCount(0);
  await capturePrMedia(page, "app-chat");
});
