"use client";

import { Bot, Calculator, Check, FileCheck2, MessageSquareText, Terminal } from "lucide-react";
import { useState } from "react";

type ClientKind = "claude" | "chatgpt";

interface McpExample {
  id: string;
  title: string;
  userMessage: string;
  toolName: string;
  toolInput: string;
  toolResponse: string;
  assistantReply: string;
  provenance: string;
}

const DEFAULT_EXAMPLE: McpExample = {
  id: "homeoffice",
  title: "Homeoffice-Pauschale",
  userMessage: "Wie hoch ist meine Homeoffice-Pauschale für 2024?",
  toolName: "get_deduction_summary",
  toolInput: `{
  "year": 2024,
  "category": "homeoffice_pauschale"
}`,
  toolResponse: `{
  "year": 2024,
  "daysRecorded": 182,
  "dailyRateEur": 6.0,
  "maxAnnualEur": 1260.0,
  "deductibleEur": 1092.0,
  "ericField": "E0102102",
  "source": "user_stated"
}`,
  assistantReply:
    "Für 2024 sind 182 Homeoffice-Tage hinterlegt. Bei 6,00 € pro Tag ergibt das deterministisch 1.092,00 € (Feld E0102102, Anlage N) — bis zum Höchstbetrag von 1.260,00 € wären noch 28 Tage offen.",
  provenance: "user_stated",
};

const EXAMPLES: readonly McpExample[] = [
  DEFAULT_EXAMPLE,
  {
    id: "receipt",
    title: "Beleg zuordnen",
    userMessage: "Ordne meine neue Logitech-Tastatur (129,00 €) den Werbungskosten zu.",
    toolName: "add_expense",
    toolInput: `{
  "idempotencyKey": "exp_2025_logitech_mx",
  "title": "Logitech MX Keys S",
  "amountEur": 129.0,
  "anlage": "N",
  "source": "beleg_ref"
}`,
    toolResponse: `{
  "saved": true,
  "category": "arbeitsmittel",
  "ericField": "E0103401",
  "sofortabzug": true,
  "receiptFile": "beleg_logitech_2025.pdf"
}`,
    assistantReply:
      "Erfasst und als Arbeitsmittel unter Anlage N (E0103401) abgelegt. Da der Betrag unter der GWG-Grenze liegt, greift der volle Sofortabzug über 129,00 €.",
    provenance: "beleg_ref",
  },
  {
    id: "eric",
    title: "ERiC-Validierung",
    userMessage: "Sind meine Daten für 2025 schon bereit für ELSTER?",
    toolName: "validate_eric_draft",
    toolInput: `{
  "year": 2025,
  "anlagen": ["N", "KAP", "SO"]
}`,
    toolResponse: `{
  "valid": true,
  "checkedFields": 42,
  "warnings": 0,
  "missingCertificates": false,
  "readyForUserSubmit": true
}`,
    assistantReply:
      "Alle 42 ERiC-Felder für Anlage N, KAP und SO wurden ohne Plausibilitätsfehler geprüft. Für die endgültige Übermittlung bestätigst du direkt in der Web-App.",
    provenance: "calculated",
  },
];

export function McpShowcase() {
  const [client, setClient] = useState<ClientKind>("claude");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const example = EXAMPLES[selectedIdx] ?? DEFAULT_EXAMPLE;

  return (
    <section id="so-funktioniert-es" className="mx-auto w-full max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-block rounded-full bg-[#F7E8EF] px-3 py-1 text-xs font-semibold text-[#6B143C]">
          MCP-Connector
        </span>
        <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-[#220B1E] sm:text-4xl">
          Dein KI-Chat wird zum Steuer-Workspace.
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[#70536A]">
          Das Modell erfasst und ordnet im Gespräch. Alle Pauschalen, Grenzwerte und ERiC-Prüfungen laufen
          ausschließlich als deterministischer Code auf deinem Server.
        </p>
      </div>

      {/* Controls: Client Switcher + Prompt Presets */}
      <div className="mt-10 flex flex-col items-center justify-between gap-4 sm:flex-row">
        <div
          role="tablist"
          aria-label="MCP-Client auswählen"
          className="inline-flex rounded-full border border-[#EBDBE5] bg-white p-1 shadow-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={client === "claude"}
            onClick={() => setClient("claude")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
              client === "claude" ? "bg-[#220B1E] text-white" : "text-[#70536A] hover:text-[#220B1E]"
            }`}
          >
            Claude Connector
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={client === "chatgpt"}
            onClick={() => setClient("chatgpt")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
              client === "chatgpt" ? "bg-[#220B1E] text-white" : "text-[#70536A] hover:text-[#220B1E]"
            }`}
          >
            ChatGPT Connector
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {EXAMPLES.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                idx === selectedIdx
                  ? "bg-[#F7E8EF] text-[#6B143C]"
                  : "border border-[#EBDBE5] bg-white text-[#70536A] hover:text-[#220B1E]"
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>

      {/* Main Showcase Card */}
      <div className="mt-5 grid grid-cols-1 gap-6 rounded-[12px] border border-[#EBDBE5] bg-white p-5 shadow-[var(--shadow-card)] lg:grid-cols-12 lg:p-7">
        {/* Left: Chat Conversation */}
        <div className="flex flex-col justify-between gap-5 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#EBDBE5] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F7E8EF] text-[#6B143C]">
                <Bot className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#220B1E]">
                  {client === "claude" ? "Claude" : "ChatGPT"} · Tax-Tracker MCP
                </p>
                <p className="text-xs text-[#70536A]">Beispieldialog · OAuth-gesichert</p>
              </div>
            </div>
            <span className="tabular-nums-mono rounded-full bg-[#FAF8FB] px-2.5 py-1 text-[11px] font-medium text-[#70536A] ring-1 ring-[#EBDBE5]">
              /mcp
            </span>
          </div>

          <div key={example.id} className="animate-stage-enter flex flex-col gap-4">
            <div className="ml-auto max-w-[88%] rounded-[12px] bg-[#220B1E] px-4 py-3 text-sm leading-relaxed text-white">
              {example.userMessage}
            </div>

            <div className="flex items-center gap-2 self-start rounded-full border border-[#EBDBE5] bg-[#FAF8FB] px-3 py-1 text-xs font-medium text-[#70536A]">
              <Terminal className="h-3.5 w-3.5 text-[#6B143C]" strokeWidth={1.75} />
              <span className="tabular-nums-mono text-[#220B1E]">{example.toolName}</span>
              <span>aufgerufen</span>
              <Check className="h-3.5 w-3.5 text-[#166534]" strokeWidth={2} />
            </div>

            <div className="max-w-[95%] rounded-[12px] border border-[#EBDBE5] bg-[#FAF8FB] px-4 py-3.5 text-sm leading-relaxed text-[#220B1E]">
              {example.assistantReply}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#EBDBE5] pt-3 text-xs text-[#70536A]">
            <span>Herkunfts-Label im Backend:</span>
            <span className="tabular-nums-mono rounded-[8px] bg-[#F7E8EF] px-2 py-0.5 font-medium text-[#6B143C]">
              source: &quot;{example.provenance}&quot;
            </span>
          </div>
        </div>

        {/* Right: Deterministic MCP Payload */}
        <div className="flex flex-col gap-3 rounded-[10px] border border-[#EBDBE5] bg-[#FAF8FB] p-4 lg:col-span-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#220B1E]">Deterministische MCP-Antwort</span>
            <span className="tabular-nums-mono text-[11px] font-medium text-[#70536A]">Streamable HTTP</span>
          </div>

          <div className="rounded-[8px] border border-[#EBDBE5] bg-white p-3">
            <p className="mb-1.5 text-[11px] font-semibold text-[#70536A]">Tool-Aufruf</p>
            <pre className="tabular-nums-mono overflow-x-auto text-xs leading-relaxed text-[#220B1E]">
              <code>{`${example.toolName}(${example.toolInput})`}</code>
            </pre>
          </div>

          <div className="flex-1 rounded-[8px] border border-[#EBDBE5] bg-white p-3">
            <p className="mb-1.5 text-[11px] font-semibold text-[#6B143C]">Geprüftes Server-Ergebnis</p>
            <pre className="tabular-nums-mono overflow-x-auto text-xs leading-relaxed text-[#220B1E]">
              <code>{example.toolResponse}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* 3 Pillars */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#F7E8EF] text-[#6B143C]">
            <MessageSquareText className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <h3 className="mt-3.5 text-base font-bold tracking-[-0.02em] text-[#220B1E]">1. Erfassen per Chat</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#70536A]">
            Belege, Fahrten oder Rückfragen laufen direkt über wenige klar definierte MCP-Tools mit Idempotenz.
          </p>
        </div>

        <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#F7E8EF] text-[#6B143C]">
            <Calculator className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <h3 className="mt-3.5 text-base font-bold tracking-[-0.02em] text-[#220B1E]">2. Rechnen auf dem Server</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#70536A]">
            Pauschalen, Höchstbeträge und Zod-Schemas prüft ausschließlich dein Backend — das Modell rät keine Zahlen.
          </p>
        </div>

        <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#F7E8EF] text-[#6B143C]">
            <FileCheck2 className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <h3 className="mt-3.5 text-base font-bold tracking-[-0.02em] text-[#220B1E]">3. ERiC &amp; ELSTER</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#70536A]">
            Ein isolierter ERiC-Prozess validiert jedes Feld gegen amtliche Plausibilitätsregeln vor deiner Freigabe.
          </p>
        </div>
      </div>
    </section>
  );
}
