"use client";

import { Check, Copy, Server, Terminal } from "lucide-react";
import { useState } from "react";

interface InstallTab {
  id: string;
  label: string;
  note: string;
  code: string;
  endpoints: readonly { name: string; value: string }[];
}

const DEFAULT_TAB: InstallTab = {
  id: "bun",
  label: "Lokal mit Bun",
  note: "Aktueller Entwicklungs-Stack (Web, Elysia API + MCP, isolierter ERiC-Prozess).",
  code: `git clone https://github.com/tax-tracker/tax-tracker.git
cd tax-tracker
bun install
bun run dev`,
  endpoints: [
    { name: "Web-App", value: "http://localhost:3000" },
    { name: "API Health", value: "http://localhost:3001/api/v1/health" },
    { name: "MCP Endpoint", value: "http://localhost:3001/mcp" },
    { name: "ERiC Service", value: "http://localhost:3002/health" },
  ],
};

const INSTALL_TABS: readonly InstallTab[] = [
  DEFAULT_TAB,
  {
    id: "mcp",
    label: "MCP-Connector",
    note: "Streamable-HTTP-Verbindung für Claude oder ChatGPT (nur auf vertrauenswürdigen Hosts freigeben).",
    code: `{
  "mcpServers": {
    "tax-tracker": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Accept": "application/json, text/event-stream"
      }
    }
  }
}`,
    endpoints: [
      { name: "Protokoll", value: "Streamable HTTP" },
      { name: "Validierung", value: "Host & Origin geprüft" },
    ],
  },
  {
    id: "docker",
    label: "Docker (Geplant)",
    note: "Geplantes Self-Hosting-Setup laut Architektur: SQLite-Volume, Debian-slim ERiC-Container und Cloudflare Tunnel.",
    code: `# Geplantes Self-Hosting-Setup (siehe APP.md)
docker compose up -d
# -> web (Next.js) + api (Elysia/MCP) + eric (x86_64 FFI) + cloudflared`,
    endpoints: [
      { name: "Persistenz", value: "SQLite + Garage S3" },
      { name: "Proxy / TLS", value: "cloudflared Tunnel" },
    ],
  },
];

export function InstallSection() {
  const [activeId, setActiveId] = useState("bun");
  const [copied, setCopied] = useState(false);

  const tab = INSTALL_TABS.find((item) => item.id === activeId) ?? DEFAULT_TAB;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(tab.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section id="installation" className="mx-auto w-full max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-block rounded-full bg-[#F7E8EF] px-3 py-1 text-xs font-semibold text-[#6B143C]">
          Installation
        </span>
        <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-[#220B1E] sm:text-4xl">
          In wenigen Minuten startklar.
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[#70536A]">
          Starte lokal mit Bun oder binde den MCP-Endpunkt direkt in deinen bevorzugten KI-Client ein.
        </p>
      </div>

      <div className="mt-10 rounded-[12px] border border-[#EBDBE5] bg-white p-5 shadow-[var(--shadow-card)] sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDBE5] pb-4">
          <div role="tablist" aria-label="Installationsmethode" className="flex flex-wrap gap-2">
            {INSTALL_TABS.map((item) => {
              const selected = item.id === tab.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setActiveId(item.id);
                    setCopied(false);
                  }}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                    selected ? "bg-[#220B1E] text-white" : "bg-[#FAF8FB] text-[#70536A] hover:text-[#220B1E]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EBDBE5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#220B1E] transition-colors hover:bg-[#F7E8EF] hover:text-[#6B143C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#166534]" strokeWidth={2} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>{copied ? "Kopiert" : "Code kopieren"}</span>
          </button>
        </div>

        <p className="mt-4 text-sm text-[#70536A]">{tab.note}</p>

        <div className="mt-4 rounded-[10px] border border-[#EBDBE5] bg-[#FAF8FB] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#70536A]">
            <Terminal className="h-3.5 w-3.5 text-[#6B143C]" strokeWidth={1.75} />
            <span>Konfiguration / Shell</span>
          </div>
          <pre className="tabular-nums-mono overflow-x-auto text-[13px] leading-relaxed text-[#220B1E]">
            <code>{tab.code}</code>
          </pre>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tab.endpoints.map((ep) => (
            <div
              key={ep.name}
              className="flex items-center justify-between gap-2 rounded-[8px] border border-[#EBDBE5] bg-white px-3.5 py-2.5"
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#70536A]">
                <Server className="h-3.5 w-3.5 text-[#6B143C]" strokeWidth={1.75} />
                {ep.name}
              </span>
              <code className="tabular-nums-mono text-xs font-medium text-[#220B1E]">{ep.value}</code>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
