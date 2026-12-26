import { expect, test, type Page } from "@playwright/test";
import { capturePrMedia } from "./pr-media";

const setup = "/einrichtung";
const receipts = "/bescheinigungen/2024";

async function signInAs(page: Page, account: "Alice" | "Mallory" | "Robin" | "Kim") {
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
  await page.getByRole("button", { name: new RegExp(`^${account}`) }).click();
}

async function holdOutcome(page: Page) {
  await page.addInitScript(`
    document.addEventListener("animationstart", ({ target }) => {
      if (!target.matches("[data-outcome]")) return;
      const middle = target.getAnimations()[0].effect.getComputedTiming().endTime / 2;
      for (const animation of target.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = middle;
      }
    });
  `);
}

test("shows success once and passes the first click through to the app", async ({ page }) => {
  await holdOutcome(page);
  await signInAs(page, "Alice");
  await expect(page).toHaveURL("/app");
  const success = page.locator("[data-outcome=success]").getByText("Angemeldet");
  await expect(success).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-outcome] :is(button, a)")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Angemeldet" })).toHaveCount(1);
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await expect(page.getByRole("menuitem", { name: "Abmelden" })).toBeVisible();
  await expect(success).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Kalender" }).first().click();
  await expect(page).toHaveURL(/\/app\/kalender/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: /^Steuerjahr/ })).toBeVisible();
  await expect(success).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Angemeldet" })).toHaveCount(0);
  await page.reload();
  await expect(success).toHaveCount(0);
});

test("skips sign-in motion when reduced motion is requested", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await holdOutcome(page);
  await signInAs(page, "Alice");
  await expect(page).toHaveURL("/app");
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
  await page.goto("/login?error=unreachable&signIn=1");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("nicht erreichbar");
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
});

test("returns a cancelled passkey to the focused button with an alert", async ({ page }) => {
  await holdOutcome(page);
  await page.addInitScript(
    'navigator.credentials.get = async () => { throw new DOMException("Cancelled", "NotAllowedError"); }',
  );
  await page.goto("/login");
  const passkey = page.getByRole("button", { name: "Mit Passkey anmelden" });
  await passkey.click();
  await expect(page.getByText("Nicht geklappt")).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-outcome] :is(button, a)")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("kein Passkey");
  await expect(passkey).toBeEnabled();
  await expect(passkey).toBeFocused();
});

test("shows a sign-in service outage and restores the options", async ({ page }) => {
  await page.route("**/api/auth/sign-in/social", (route) => route.abort());
  await page.goto("/login");
  const google = page.getByRole("button", { name: "Mit Google anmelden" });
  await google.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("nicht erreichbar");
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
  await expect(google).toBeEnabled();
});

test("locks the app and the API for visitors without a session", async ({ page, request }) => {
  await page.goto("/app");

  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  expect((await request.get("/api/v1/me")).status()).toBe(401);
});

test("signs in an allowed account and signs out again", async ({ page }) => {
  await signInAs(page, "Alice");

  await expect(page).toHaveURL("/app");
  await expect(page.getByText("Alice Example")).toBeVisible();

  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Chat verbinden" }).click();
  await expect(page.getByRole("heading", { name: "MCP-Adresse eintragen" })).toBeVisible();
  await expect(page.getByText("Server erreichbar")).toHaveCount(0);
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/app");
  await expect(page).toHaveURL("/login");
});

test("keeps the SSO button in place while checking passkey support", async ({ page }) => {
  const scripts = Promise.withResolvers<void>();
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  const sso = page.getByRole("button", { name: "Mit Single Sign-on anmelden" });
  const before = await sso.boundingBox();
  const disabled = await sso.isDisabled();
  scripts.resolve();
  await expect(page.getByRole("button", { name: "Mit Passkey anmelden" })).toBeVisible();
  await expect(sso).toBeEnabled();
  expect(await sso.boundingBox()).toEqual(before);
  expect(disabled).toBe(true);
});

test("offers only configured providers and starts the Google sign-in", async ({ page, baseURL }) => {
  await page.goto("/login");
  await expect(page.getByRole("main").getByRole("button")).toHaveText([
    "Mit GitHub anmelden",
    "Mit Google anmelden",
    "Mit Single Sign-on anmelden",
    "Mit Passkey anmelden",
  ]);
  await capturePrMedia(page, "anmelden");

  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
  await page.getByRole("button", { name: "Mit Google anmelden" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  expect(new URL(page.url()).searchParams.get("redirect_uri")).toBe(`${baseURL}/api/auth/callback/google`);
});

test("starts a provider configured only on the API", async ({ page, baseURL }) => {
  await page.route("https://github.com/login/oauth/authorize**", (route) => route.fulfill({ body: "GitHub" }));
  await page.goto("/login");
  await page.getByRole("button", { name: "Mit GitHub anmelden" }).click();
  await page.waitForURL("https://github.com/login/oauth/authorize**");
  expect(new URL(page.url()).searchParams.get("redirect_uri")).toBe(`${baseURL}/api/auth/callback/github`);
});

for (const path of [setup, receipts]) {
  test(`returns to ${path} after failed social sign-ins`, async ({ page }) => {
    await page.goto(path);
    async function deny(provider: string, authorize: string) {
      await page.route(authorize, (route) => {
        const query = new URL(route.request().url()).searchParams;
        const callback = new URL(query.get("redirect_uri")!);
        callback.searchParams.set("state", query.get("state")!);
        callback.searchParams.set("error", "access_denied");
        return route.fulfill({ status: 302, headers: { location: callback.href } });
      });
      const start = page.waitForRequest("**/api/auth/sign-in/social");
      const returned = page.waitForResponse(`**/api/auth/callback/${provider.toLowerCase()}?*`);
      await page.getByRole("button", { name: `Mit ${provider} anmelden` }).click();
      expect((await start).postDataJSON().callbackURL).toBe(path);
      await returned;
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      expect(new URL(page.url()).searchParams.get("callbackURL")).toBe(path);
    }
    await deny("Google", "https://accounts.google.com/**");
    await deny("GitHub", "https://github.com/login/oauth/authorize**");
    const sso = page.getByRole("button", { name: "Mit Single Sign-on anmelden" });
    await sso.click();
    await page.getByRole("button", { name: /^Mallory/ }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("nicht freigegeben");
    await sso.click();
    await page.getByRole("button", { name: /^Alice/ }).click();
    await expect(page).toHaveURL(path);
  });
}

test("hides passkeys when the browser host does not match the RP ID", async ({ page, baseURL }) => {
  const url = new URL("/login", baseURL);
  url.hostname = "127.0.0.1";
  await page.goto(url.href);
  await expect(page.getByRole("button", { name: "Mit Google anmelden" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mit Passkey anmelden" })).toHaveCount(0);
});

test("keeps passkey management available without WebAuthn JSON support", async ({ page }) => {
  await page.addInitScript("delete PublicKeyCredential.parseRequestOptionsFromJSON");
  await signInAs(page, "Alice");
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await expect(page.getByRole("menuitem", { name: "Abmelden" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Passkeys" }).click();
  await expect(page.getByText(/Passkeys sind in diesem Browser/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Passkey einrichten" })).toHaveCount(0);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Mit Google anmelden" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mit Passkey anmelden" })).toHaveCount(0);
});

test("signs in with a named passkey and distinguishes two passkeys created on the same day", async ({ page }) => {
  const webAuthn = await page.context().newCDPSession(page);
  await webAuthn.send("WebAuthn.enable");
  const addAuthenticator = () =>
    webAuthn.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });
  const { authenticatorId } = await addAuthenticator();
  await signInAs(page, "Alice");
  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Passkeys" }).click();
  const name = page.getByRole("textbox", { name: /Name des Passkeys/ });
  await name.fill("Laptop");
  await page.getByRole("button", { name: "Passkey einrichten" }).click();
  const passkeys = page.getByRole("list", { name: "Eingerichtete Passkeys" }).getByRole("listitem");
  await expect(passkeys).toHaveCount(1);
  await expect(passkeys).toContainText("Laptop");
  await expect(name).toHaveValue("");
  await capturePrMedia(page, "passkeys");

  await page.getByRole("button", { name: "Konto von Alice Example" }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await page.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await expect(page).toHaveURL("/app");

  async function retryPasskey(path: string) {
    await page.context().clearCookies();
    await page.goto(path);
    await page.evaluate(() => {
      const get = navigator.credentials.get.bind(navigator.credentials);
      navigator.credentials.get = async () => {
        navigator.credentials.get = get;
        throw new DOMException("Cancelled", "NotAllowedError");
      };
    });
    const passkey = page.getByRole("button", { name: "Mit Passkey anmelden" });
    await passkey.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("kein Passkey");
    await passkey.click();
    await expect(page).toHaveURL(path);
  }

  await retryPasskey(setup);
  await retryPasskey(receipts);

  await page.goto("/app/passkeys");
  await webAuthn.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  await addAuthenticator();
  await page.getByRole("button", { name: "Passkey einrichten" }).click();
  await expect(passkeys).toHaveCount(2);
  await page.addInitScript("delete PublicKeyCredential.parseRequestOptionsFromJSON");
  await page.reload();
  await expect(page.getByRole("button", { name: "Passkey einrichten" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Laptop .+ löschen$/ }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Laptop");
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(passkeys).toHaveCount(1);
  await expect(passkeys).not.toContainText("Laptop");
  await page.getByRole("button", { name: /^Passkey .+ löschen$/ }).click();
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(page.getByRole("list", { name: "Eingerichtete Passkeys" })).toHaveCount(0);
});

test("bestätigt die ELSTER-Datenschutzhinweise vor der ersten ERiC-Nutzung", async ({ page }, { retry }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, retry === 0 ? "Robin" : "Kim");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/erklaerung?jahr=2025");
  await expect(page.getByRole("button", { name: "Jetzt mit ELSTER prüfen" })).toBeDisabled();
  expect((await page.request.post("/api/v1/years/2025/validate")).status()).toBe(403);

  const notice = page.getByRole("region", { name: "ELSTER-Datenschutzhinweise" });
  await page.goto("/einrichtung");
  await expect(notice).toBeVisible();
  await page.goto("/bescheinigungen/2025");
  await expect(notice).toBeVisible();
  await page.goto("/app/profil");
  await expect(notice.getByRole("link", { name: "Informationsschreiben der Steuerverwaltung (PDF)" })).toBeVisible();
  await expect(notice).toContainText(/Beim Speichern.*Photon.*FOSSGIS Valhalla.*IP-Adresse.*Konto/);
  await expect(notice.getByRole("link", { name: "Datenschutzerklärung" })).toHaveAttribute("href", "/datenschutz");
  await expect(notice.getByText("Datenschutzhinweis der Finanzverwaltung")).toBeVisible();
  await expect(page.getByLabel("Vorname", { exact: true })).toHaveCount(0);
  await capturePrMedia(page, "elster-datenschutzhinweise");
  await notice.getByRole("button", { name: "Kenntnisnahme bestätigen" }).click();
  await expect(page.getByLabel("Vorname", { exact: true })).toBeVisible();
  await page.reload();
  await expect(notice).toHaveCount(0);
  expect((await page.request.get("/api/v1/profile/finanzaemter")).ok()).toBe(true);
});

test("rejects an account whose email is not allowed", async ({ page }) => {
  await holdOutcome(page);
  await signInAs(page, "Mallory");

  await expect(page).toHaveURL(/\/login\?error=/);
  await expect(page.getByText("Nicht geklappt")).toHaveCSS("opacity", "1");
  await page.mouse.wheel(0, 100);
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mit Single Sign-on anmelden" })).toBeEnabled();
  await page.getByRole("link", { name: "Impressum" }).click();
  await expect(page.getByRole("heading", { name: "Impressum" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-outcome]")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "nicht freigegeben" })).toBeVisible();
  await page.goto("/app");
  await expect(page).toHaveURL("/login");
});

for (const [target, expected] of [
  ["/app?source=login", "/app?source=login"],
  ["https://untrusted.example", "/app"],
  ["//untrusted.example", "/app"],
  ["/\\untrusted.example", "/app"],
] as const) {
  test(`sign-in validates callback URL ${target}`, async ({ page }) => {
    await page.route("**/api/auth/sign-in/social", (route) => route.abort());
    await page.goto(`/login?${new URLSearchParams({ callbackURL: target })}`);
    const [request] = await Promise.all([
      page.waitForRequest((outgoing) => outgoing.url().endsWith("/api/auth/sign-in/social")),
      page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click(),
    ]);
    const callback = new URL(request.postDataJSON().callbackURL, page.url());
    expect(callback.searchParams.get("signIn")).toBe("1");
    callback.searchParams.delete("signIn");
    expect(callback.href).toBe(new URL(expected, page.url()).href);
  });
}
