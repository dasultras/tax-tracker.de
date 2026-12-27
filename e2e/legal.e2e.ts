import { expect, test } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

for (const path of ["/", "/login", "/consent", "/app"]) {
  test(`links to the legal pages from ${path}`, async ({ page }) => {
    if (path === "/app") {
      await page.goto("/login");
      await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
      await page.getByRole("button", { name: /^Alice/ }).click();
      await expect(page).toHaveURL("/app");
    } else {
      await page.goto(path);
    }

    const imprint = page.getByRole("link", { name: "Impressum", exact: true });
    const privacy = page.getByRole("link", { name: "Datenschutz", exact: true });
    await expect(imprint).toBeVisible();
    await expect(privacy).toBeVisible();
    await imprint.click();
    await expect(page).toHaveURL("/impressum");
    await page.goBack();
    await expect(page).toHaveURL(path);
    await privacy.click();
    await expect(page).toHaveURL("/datenschutz");
  });
}

test("shows the imprint and links back to a landing page section", async ({ page }) => {
  await page.goto("/impressum");

  await expect(page.locator("h1")).toHaveText("Impressum");
  const content = page.getByRole("main");
  await Promise.all(
    ["Erika Muster", "Musterstraße 1", "48143 Münster", "Deutschland"].map((line) =>
      expect(content).toContainText(line),
    ),
  );
  await expect(content.getByRole("link", { name: "kontakt@tax-tracker.example" })).toHaveAttribute(
    "href",
    "mailto:kontakt@tax-tracker.example",
  );
  await expect(content.getByRole("link", { name: "+49 251 1234567" })).toHaveAttribute("href", "tel:+492511234567");
  const robots = page.locator('meta[name="robots"]');
  await expect(robots).toHaveAttribute("content", /\bnoindex\b/);
  await expect(robots).toHaveAttribute("content", /(?:^|,\s*)follow(?:,|$)/);

  await capturePrMedia(page, "impressum");

  await page.getByRole("banner").getByRole("link", { name: "Ablauf", exact: true }).click();
  await expect(page).toHaveURL("/#ablauf");

  await page.getByRole("button", { name: "Was kann Tax-Tracker noch nicht?" }).click();
  const faq = page.getByRole("region", { name: "Häufige Fragen" });
  const answer = faq.locator("[data-slot=accordion-content][data-state=open]");
  await expect(answer).toContainText("Zusammenveranlagung");
  // WHY: Playwright calls clipped text visible, so compare the panel with its content.
  await expect.poll(() => answer.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
});

test("shows the privacy notice for the configured services", async ({ page }) => {
  await page.goto("/datenschutz");

  await expect(page.locator("h1")).toHaveText("Datenschutzerklärung");
  const content = page.getByRole("main");
  await expect(content).toContainText("Erika Muster");
  await expect(content).toContainText("Musterstraße 1");
  await expect(content).toContainText("48143 Münster");
  await expect(content.getByRole("link", { name: "kontakt@tax-tracker.example" })).toHaveAttribute(
    "href",
    "mailto:kontakt@tax-tracker.example",
  );
  await expect(content.getByRole("link", { name: "+49 251 1234567" })).toHaveAttribute("href", "tel:+492511234567");
  await expect(content).toContainText("Beispiel-Hoster GmbH (Deutschland)");
  await expect(content.getByRole("heading", { name: "Cloudflare", exact: true })).toBeVisible();
  await expect(content).toContainText(/Beim Speichern.*automatisch.*Photon.*Valhalla/);
  await expect(content).toContainText(/Kilometer.*verschlüsselt im Profil/);
  await expect(content).toContainText("Dev OIDC");
  await expect(content).toContainText("GitHub");
  await expect(content.getByRole("link", { name: "Datenschutzerklärung von Google" })).toBeVisible();
  await expect(content).toContainText(/Wohnort.*Kennung.*Zeitraum.*KI-Namen.*Beschäftigungszeitraum/);
  await expect(content).toContainText(/Krankheitstage im Arbeitskalender.*Art. 9/);
  await expect(content).toContainText(/Arbeitskalender.*Regeln.*Ausnahmen.*Urlaubs- und Krankheitstage.*Fahrtage/);
  await expect(content.getByRole("heading", { name: /Widerspruch.*(?:Art\.|Artikel)\s*21\b/i })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});
