import { AppBridge, getToolUiResourceUri, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
import { CallToolResultSchema, ListToolsResultSchema, ReadResourceResultSchema } from "@modelcontextprotocol/core";

async function rpc(method: string, params: object) {
  const response = await fetch("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = await response.text();
  const data =
    body
      .split("\n")
      .find((line) => line.startsWith("data: "))
      ?.slice(6) ?? body;
  return JSON.parse(data).result;
}

async function show(name: string, args: Record<string, unknown>, theme: "light" | "dark", tools = true) {
  const { tools: catalog } = ListToolsResultSchema.parse(await rpc("tools/list", {}));
  const tool = catalog.find((candidate) => candidate.name === name);
  if (!tool) throw new Error("Missing tool");
  const uri = getToolUiResourceUri(tool);
  if (!uri) throw new Error("Missing UI");
  const resource = ReadResourceResultSchema.parse(await rpc("resources/read", { uri })).contents[0];
  if (!resource || !("text" in resource)) throw new Error("Missing HTML");
  const result = CallToolResultSchema.parse(await rpc("tools/call", { name, arguments: args }));
  window.remountCard = async (rejectTool) => {
    const frame = document.createElement("iframe");
    frame.allow = "local-network-access *; loopback-network *";
    frame.sandbox.add("allow-scripts", "allow-forms");
    document.body.replaceChildren(frame);
    document.body.style.backgroundColor = theme === "dark" ? "#19171a" : "white";
    const bridge = new AppBridge(
      null,
      { name: "Test", version: "1" },
      {
        ...(tools ? { serverTools: {}, openLinks: {} } : {}),
        updateModelContext: { text: {} },
      },
      { hostContext: { theme, toolInfo: { tool } } },
    );
    bridge.onopenlink = async ({ url }) => {
      document.body.dataset.link = url;
      return {};
    };
    bridge.oncalltool = async (params) => {
      if (params.name === rejectTool) {
        frame.dataset.rejectedTool = params.name;
        throw new Error("Tool call blocked by host");
      }
      if (params.name === "update_year_angaben") document.body.dataset.patch = JSON.stringify(params.arguments);
      return CallToolResultSchema.parse(await rpc("tools/call", params));
    };
    bridge.onupdatemodelcontext = async ({ content }) => {
      const change = content?.[0];
      if (change?.type === "text") document.body.dataset.change = change.text;
      return {};
    };
    bridge.onsizechange = ({ height }) => {
      if (height) frame.height = String(Math.ceil(height));
    };
    bridge.oninitialized = () => {
      void bridge.sendToolResult(result);
    };
    await bridge.connect(new PostMessageTransport(frame.contentWindow!, frame.contentWindow!));
    frame.srcdoc = resource.text;
  };
  await window.remountCard();
}

declare global {
  interface Window {
    showCard: typeof show;
    remountCard: (rejectTool?: string) => Promise<void>;
  }
}
window.showCard = show;
