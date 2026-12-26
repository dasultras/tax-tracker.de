import { expect, test, type Page } from "@playwright/test";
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

  await expect(page.locator("#installation ~ #verbinden")).toBeVisible();
  await capturePrMedia(page, "landing-home");
  await page.getByRole("button", { name: /Arbeitsmittel/ }).click();
  await expect(page.getByText("get_entry_schema · add_entry", { exact: true })).toBeVisible();
  await expect(page.locator("#ablauf")).toBeVisible();
  const setup = page.locator("#verbinden");
  await expect(setup.getByRole("listitem")).toHaveCount(2);
  await expect(setup.getByRole("link", { name: "Self-Hosting" })).toHaveAttribute("href", "#installation");
  await expect(setup.getByText(mcpUrl, { exact: true })).toBeVisible();
  await expect(setup.getByRole("button", { name: "Andere KI" })).toBeVisible();
  await expect(setup.getByRole("link", { name: "Web-App" })).toHaveAttribute("href", "/app/zertifikate");

  const chatGptToggle = setup.getByRole("button", { name: "ChatGPT-Anleitung" });
  const copyAndOpenLink = setup.getByRole("link", { name: "Adresse kopieren & ChatGPT öffnen" });
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();

  await hero.getByRole("link", { name: "ChatGPT" }).click();
  await expect(page).toHaveURL(new URL("#verbinden", browserUrl).href);
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "true");
  await expect(setup.locator("ol ol > li")).toHaveCount(3);
  await expect(copyAndOpenLink).toBeVisible();
  await expect(copyAndOpenLink).toHaveAttribute("href", "https://chatgpt.com/plugins");
  await expect(setup.getByRole("link", { name: "Zu Claude hinzufügen" })).toHaveAttribute("href", claudeSetup.href);
  await capturePrMedia(page, "connector-setup");

  await chatGptToggle.click();
  await expect(chatGptToggle).toHaveAttribute("aria-pressed", "false");
  await expect(copyAndOpenLink).toBeHidden();
  await capturePrMedia(page, "connector-setup-minimal");

  await setup.getByRole("button", { name: "Andere KI" }).click();
  await expect(setup.locator("ol ol > li")).toHaveCount(2);
  await expect(setup.getByRole("button", { name: "Zurück" })).toBeVisible();
  await capturePrMedia(page, "connector-setup-other");
  await setup.getByRole("button", { name: "Zurück" }).click();
  await expect(setup.locator("ol ol")).toBeHidden();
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

  async function checkAnswer(name: string, detail: string) {
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("region", { name })).toContainText(detail);
  }
  await checkAnswer("Welche Formulare kann ich mit ELSTER übermitteln?", "Hersteller-ID");
  await checkAnswer("Wer betreibt den Server?", "Docker Compose");
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: /^Alice/ }).click();
  await expect(page).toHaveURL("/app");
}

test("keeps the landing page at the top after a logo click until ChatGPT is selected", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await login(page);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const logo = page.getByRole("link", { name: "Tax-Tracker, zur Homepage" });
  await expect(logo).toBeInViewport();
  // WHY: locator.click() scrolls the sticky logo into the center before clicking.
  const box = (await logo.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL("/");
  const hero = page.getByRole("region", { name: "Tax-Tracker." });
  await expect(hero).toBeVisible();
  const positions = await page.locator("html").evaluate(async (root) => {
    const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(() => resolve(root.scrollTop)));
    return [root.scrollTop, await nextFrame(), await nextFrame(), await nextFrame()];
  });
  await capturePrMedia(page, "landing-logo");
  expect(positions).toEqual([0, 0, 0, 0]);

  await hero.getByRole("link", { name: "ChatGPT" }).click();
  await expect(page).toHaveURL("/#verbinden");
  await expect(page.getByRole("button", { name: "ChatGPT-Anleitung", pressed: true })).toBeInViewport();
});

test("führt aus der leeren Übersicht direkt zur Chat-Verbindung", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Chat verbinden" }).click();
  await expect(page).toHaveURL("/app/chat");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chat verbinden");
  await expect(page.getByRole("button", { name: "Connector-Adresse kopieren" })).toBeVisible();
  await expect(page.locator('a[href="#installation"]')).toHaveCount(0);
  await capturePrMedia(page, "app-chat");
});
