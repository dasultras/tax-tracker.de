import { expect, test } from "bun:test";
import { claudeConnectorUrl, cursorConnectorUrl, vscodeConnectorUrl } from "./assistant-links";

const url = "https://example.org/steuer/ä?x=1&y=+%20";

test("Claude preserves the connector URL", () => {
  expect(new URL(claudeConnectorUrl(url)).searchParams.get("connectorUrl")).toBe(url);
});

test("Cursor receives a UTF-8 Base64 configuration", () => {
  const params = new URL(cursorConnectorUrl(url)).searchParams;
  expect(params.get("name")).toBe("Tax-Tracker");
  expect(Buffer.from(params.get("config") ?? "", "base64").toString()).toBe(JSON.stringify({ url }));
});

test("VS Code receives an encoded install URI inside the redirect", () => {
  const redirect = new URL(vscodeConnectorUrl(url)).searchParams.get("url") ?? "";
  const [command, config] = redirect.split("?");
  expect(command).toBe("vscode:mcp/install");
  expect(JSON.parse(decodeURIComponent(config ?? ""))).toEqual({ name: "tax-tracker", type: "http", url });
});
