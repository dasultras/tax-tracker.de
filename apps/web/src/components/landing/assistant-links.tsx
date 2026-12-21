export const CHATGPT_PLUGINS_URL = "https://chatgpt.com/plugins";
export const OPEN_CHATGPT_SETUP_EVENT = "tax-tracker:open-chatgpt-setup";

export function claudeConnectorUrl(mcpUrl: string): string {
  const url = new URL("https://claude.ai/customize/connectors");
  url.search = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: "Tax-Tracker",
    connectorUrl: mcpUrl,
  }).toString();
  return url.href;
}

export const HERO_BUTTON_CLASSES = {
  claude: "rounded-full bg-[#D97757] pr-5 pl-4 text-white shadow-sm hover:bg-[#C66647]",
  chatgpt: "rounded-full bg-[#0D0D0D] pr-5 pl-4 text-white shadow-sm hover:bg-[#242424]",
} as const;

export const GEMINI_URL = "https://gemini.google.com";
export const PERPLEXITY_URL = "https://www.perplexity.ai";

export function cursorConnectorUrl(mcpUrl: string) {
  const bytes = new TextEncoder().encode(JSON.stringify({ url: mcpUrl }));
  const config = btoa(String.fromCharCode(...bytes));
  return `https://cursor.com/en/install-mcp?${new URLSearchParams({ name: "Tax-Tracker", config })}`;
}

export function vscodeConnectorUrl(mcpUrl: string) {
  const config = JSON.stringify({ name: "tax-tracker", type: "http", url: mcpUrl });
  return `https://vscode.dev/redirect?url=${encodeURIComponent(`vscode:mcp/install?${encodeURIComponent(config)}`)}`;
}
