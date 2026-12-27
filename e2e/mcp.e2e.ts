import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "../packages/shared/src/contracts/health";
import { acknowledgeEricNotice } from "./eric-notice";
import { cardAccount, testCards, wage } from "./mcp-cards";
import { capturePrMedia } from "./pr-media";

const redirectUri = "https://mcp-client.example/callback";

for (const flow of ["cards", "consent", "denial", "read-only default", "read-only refresh"] as const) {
  test(`MCP OAuth ${flow}`, async ({ page, request }) => {
    if (flow === "cards") test.setTimeout(120_000);
    const unauthenticated = await request.post("/mcp");
    expect(unauthenticated.status()).toBe(401);
    const metadataUrl = unauthenticated.headers()["www-authenticate"]?.match(/resource_metadata="([^"]+)"/)?.[1];
    if (!metadataUrl) throw new Error("Missing MCP discovery URL");

    const protectedResource = await request.get(metadataUrl);
    expect(protectedResource.ok()).toBeTruthy();
    const { resource, authorization_servers } = await protectedResource.json();
    const authorizationServer = await request.get(
      new URL("/.well-known/oauth-authorization-server", authorization_servers[0]).href,
    );
    expect(authorizationServer.ok()).toBeTruthy();
    const { authorization_endpoint, token_endpoint, registration_endpoint, code_challenge_methods_supported } =
      await authorizationServer.json();
    expect(code_challenge_methods_supported).toContain("S256");

    const useDefaults = flow === "read-only default";
    const readOnly = useDefaults || flow === "read-only refresh";
    const accept = flow !== "denial";
    const scope = [mcpStatusScope, mcpTaxReadScope, ...(readOnly ? [] : [mcpTaxWriteScope]), "offline_access"].join(
      " ",
    );
    const registration = await request.post(registration_endpoint, {
      data: {
        client_name: "Playwright MCP",
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        scope: useDefaults ? undefined : readOnly ? mcpTaxReadScope : scope,
      },
    });
    expect(registration.status()).toBe(201);
    const { client_id, scope: registeredScope } = await registration.json();
    expect(registeredScope).toBe(scope);
    const verifier = randomBytes(32).toString("base64url");
    const state = randomBytes(16).toString("hex");
    const authorize = new URL(authorization_endpoint);
    authorize.search = new URLSearchParams({
      client_id,
      response_type: "code",
      redirect_uri: redirectUri,
      resource,
      ...(useDefaults ? {} : { scope: registeredScope }),
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();

    await page.route(`${redirectUri}?*`, (route) => route.fulfill({ body: "OAuth callback" }));
    await page.goto(authorize.href);
    await expect(page).toHaveURL(/\/login\?/);
    const signedQuery = new URL(page.url()).search.slice(1);
    const signIn = page.waitForRequest("**/api/auth/sign-in/social");
    await page.getByRole("button", { name: "Mit Single Sign-on anmelden" }).click();
    expect((await signIn).postDataJSON()).toMatchObject({
      callbackURL: "/app",
      errorCallbackURL: `/login?${signedQuery}`,
      oauth_query: signedQuery,
    });
    await page.getByRole("button", { name: flow === "cards" ? cardAccount : /^Alice/ }).click();
    await expect(page.getByRole("heading", { name: "MCP-Zugriff freigeben" })).toBeVisible();
    await expect(page.locator("[data-outcome]")).toHaveCount(0);
    await expect(page.getByText("Playwright MCP")).toBeVisible();
    await expect(page.getByText("Anbieter ungeprüft (veraltete Anmeldeart) – Adresse prüfen.")).toBeVisible();
    await expect(page.getByText("Weiterleitungsadresse", { exact: true })).toBeVisible();
    await expect(page.getByText(redirectUri, { exact: true })).toBeVisible();
    await expect(page.getByText("Serverstatus abrufen")).toBeVisible();
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: /Arbeitskalender und Profilstatus lesen.*ELSTER-Zertifikat.*Datenschutzhinweise/ }),
    ).toBeVisible();
    await expect(page.getByText(/Arbeitskalender.*bearbeiten.*ELSTER prüfen/)).toBeVisible({ visible: !readOnly });
    await expect(page.getByText("Die Verbindung ohne erneute Anmeldung verlängern")).toBeVisible({
      visible: !useDefaults,
    });
    await expect(page.getByText(/willigst du.*Wohnort.*KI-Namen.*Büro 1.*Krankheitstage/)).toBeVisible();
    if (flow === "consent") {
      const beforeHydration = await page.context().newPage();
      await beforeHydration.route("**/*", (route) =>
        route.request().resourceType() === "script" ? route.abort() : route.continue(),
      );
      await beforeHydration.goto(page.url());
      await expect(beforeHydration.getByRole("button", { name: "Zugriff erlauben" })).toBeDisabled();
      await expect(beforeHydration.getByRole("button", { name: "Ablehnen" })).toBeDisabled();
      await beforeHydration.close();
      await capturePrMedia(page, "mcp-consent-dcr-unverified");
    }
    await page.getByRole("button", { name: accept ? "Zugriff erlauben" : "Ablehnen" }).click();

    await expect(page).toHaveURL(new RegExp(`^${redirectUri}\\?`));
    const callback = new URL(page.url());
    expect(callback.searchParams.get("state")).toBe(state);
    expect(callback.searchParams.get("iss")).toBe(authorization_servers[0]);
    if (!accept) {
      expect(callback.searchParams.get("error")).toBe("access_denied");
      expect(callback.searchParams.has("code")).toBe(false);
      return;
    }

    const code = callback.searchParams.get("code");
    if (!code) throw new Error("Missing authorization code");
    const token = await request.post(token_endpoint, {
      form: {
        grant_type: "authorization_code",
        client_id,
        redirect_uri: redirectUri,
        code,
        code_verifier: verifier,
        resource,
      },
    });
    expect(token.ok()).toBeTruthy();
    const { access_token, refresh_token, token_type, scope: grantedScope } = await token.json();
    expect(grantedScope).toBe(useDefaults ? [mcpStatusScope, mcpTaxReadScope].join(" ") : scope);
    expect(token_type.toLowerCase()).toBe("bearer");
    if (useDefaults) expect(refresh_token).toBeUndefined();
    else expect(refresh_token).toEqual(expect.any(String));
    let accessToken = access_token;
    if (flow === "read-only refresh") {
      const refresh = await request.post(token_endpoint, {
        form: { grant_type: "refresh_token", client_id, refresh_token, resource },
      });
      expect(refresh.status()).toBe(200);
      const rotated = await refresh.json();
      expect(rotated.refresh_token).toEqual(expect.any(String));
      expect(rotated.refresh_token).not.toBe(refresh_token);
      accessToken = rotated.access_token;
    }
    function toolRequest(name: string, args: object = {}) {
      return request.post(resource, {
        headers: {
          authorization: `Bearer ${accessToken}`,
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-11-25",
        },
        data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
      });
    }

    async function callTool(name: string, args: object = {}) {
      const result = await toolRequest(name, args);
      expect(result.ok()).toBeTruthy();
      const body = await result.text();
      const data =
        body
          .split("\n")
          .find((line) => line.startsWith("data: "))
          ?.slice(6) ?? body;
      const rpc = JSON.parse(data);
      expect(rpc.error).toBeUndefined();
      expect(rpc.result?.isError).not.toBe(true);
      return rpc.result.structuredContent;
    }

    if (flow === "cards" || flow === "read-only refresh") await testCards(page, accessToken, readOnly, callTool);
    if (flow === "cards") return;
    expect(await callTool("get_system_status")).toEqual({ status: "ok" });
    expect(await callTool("get_entry_schema", { jahr: 2022, kind: "n.homeoffice" })).toMatchObject({
      jahr: 2022,
      regeln: expect.arrayContaining([expect.stringContaining("120 Tage")]),
    });
    if (readOnly) {
      const forbidden = await toolRequest("add_entry");
      expect(forbidden.status()).toBe(403);
      expect(forbidden.headers()["www-authenticate"]).toContain(mcpTaxWriteScope);
      return;
    }
    await acknowledgeEricNotice(page);
    const savedProfile = await page.request.get("/api/v1/profile");
    expect(savedProfile.ok()).toBe(true);
    if (!(await savedProfile.json()).profile) {
      const response = await page.request.put("/api/v1/profile", {
        data: {
          person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
          adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
          bufa: "5201",
          bank: { keine: true },
          religion: [],
          staetten: [],
        },
      });
      expect(response.ok()).toBe(true);
    }

    const jahr = 2023;
    const lstb = "MCP-Lohnsteuerbescheinigung";
    const arbeitsmittel = "MCP-Arbeitsmonitor";
    expect(
      await callTool("add_entry", {
        jahr,
        kind: "lstb",
        titel: lstb,
        herkunft: "beleg",
        idempotency_key: "mcp-e2e-lstb",
        payload: wage,
      }),
    ).toMatchObject({ kind: "lstb", titel: lstb, via: client_id });
    expect(
      await callTool("add_entry", {
        jahr,
        kind: "n.arbeitsmittel",
        titel: arbeitsmittel,
        datum: "2023-06-05",
        payload: { betrag_cent: 32_940, ust_pct: 19, beruflicher_anteil_pct: 100 },
        herkunft: "nutzer",
        idempotency_key: "mcp-e2e-arbeitsmittel",
      }),
    ).toMatchObject({ kind: "n.arbeitsmittel", titel: arbeitsmittel, via: client_id });
    expect(await callTool("update_year_angaben", { jahr, beruf: "Softwareentwickler" })).toMatchObject({
      jahr,
      angaben: { beruf: "Softwareentwickler" },
    });
    expect(await callTool("validate_year", { jahr })).toMatchObject({ valid: true, status: "geprueft" });

    await page.goto(`/app/belege?jahr=${jahr}`);
    await expect(page.getByRole("row").filter({ hasText: lstb })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: arbeitsmittel })).toBeVisible();

    await page.goto(`/app/erklaerung?jahr=${jahr}`);
    await expect(page.getByRole("heading", { name: "Anlage N" })).toBeVisible();
    await expect(page.getByText("Geprüft", { exact: true })).toBeVisible();
    await expect(page.getByText("42.137,25 €", { exact: true })).toBeVisible();
    await expect(page.getByText("Arbeitsmittel", { exact: true }).locator("..")).toContainText("329,40 €");
  });
}
