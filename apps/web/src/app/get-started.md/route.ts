import { parseEnv } from "@tax-tracker/shared/env";

export const dynamic = "force-dynamic";

export function GET() {
  const { BETTER_AUTH_URL } = parseEnv(process.env);
  const mcpUrl = new URL("/mcp", new URL(BETTER_AUTH_URL).origin).href;

  return new Response(
    `# Tax-Tracker einrichten

Richte im aktuellen Client den globalen MCP-Server \`tax-tracker\` mit Streamable HTTP und OAuth ein. Behalte alle anderen Server bei. Verwende nur die passende Anleitung und führe nur den Einrichtungsschritt aus.

- **Claude Code** — \`claude mcp add --scope user --transport http tax-tracker ${mcpUrl}\`. Zur Anmeldung in \`/mcp\` den Server auswählen und „Authenticate“ starten.
- **Codex** — \`codex mcp add tax-tracker --url ${mcpUrl}\`. Anmeldung mit \`codex mcp login tax-tracker\`.
- **OpenCode** — \`opencode mcp add tax-tracker --url ${mcpUrl}\`. Anmeldung mit \`opencode mcp auth tax-tracker\`.
- **Cursor** — In \`~/.cursor/mcp.json\` ergänzen:

      {"mcpServers":{"tax-tracker":{"url":"${mcpUrl}"}}}

- **VS Code** — In der globalen MCP-Konfiguration („MCP: Open User Configuration“) ergänzen:

      {"servers":{"tax-tracker":{"type":"http","url":"${mcpUrl}"}}}

- **Gemini CLI, Antigravity, Windsurf, Cline, Zed und andere Clients** — Als globalen Remote-Server mit Streamable HTTP unter ${mcpUrl} und OAuth hinzufügen.

Teile dem Nutzer den Anmeldeschritt für seinen Client mit. Ohne eigenen Anmeldebefehl soll er in der MCP-Serverliste „tax-tracker“ verbinden und die Freigabe im Browser bestätigen. Warte nicht auf die Browseranmeldung. Sobald die Tools geladen sind, prüfe die Verbindung mit \`get_system_status\`. Bis dahin melde die Prüfung als ausstehend.
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
