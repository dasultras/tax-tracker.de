"use client";

import { GoogleGeminiIcon, GoogleIcon } from "@dev.icons/react";
import { ClaudeIcon, OpenaiIcon, PerplexityIcon } from "@dev.icons/react/mono";
import { cn } from "cn";
import { ArrowUpRight, Check, Copy, Ellipsis, LockKeyhole } from "lucide-react";
import { Inter } from "next/font/google";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import {
  CHATGPT_PLUGINS_URL,
  GEMINI_URL,
  OPEN_CHATGPT_SETUP_EVENT,
  PERPLEXITY_URL,
  claudeConnectorUrl,
  cursorConnectorUrl,
  vscodeConnectorUrl,
} from "@/components/landing/assistant-links";

const inter = Inter({
  subsets: ["latin"],
  weight: ["500"],
  display: "swap",
});

const guides = [
  {
    name: "ChatGPT",
    Icon: OpenaiIcon,
    url: CHATGPT_PLUGINS_URL,
    first: "Oben rechts „+“ → Benutzerdefinierten MCP-Server hinzufügen.",
    third: "„OAuth“ wählen → Als Plugin erstellen.",
  },
  {
    name: "Gemini",
    Icon: GoogleGeminiIcon,
    url: GEMINI_URL,
    first: "Einstellungen → Verbundene Apps → Benutzerdefinierte App.",
    third: "Per OAuth verbinden.",
  },
  {
    name: "Perplexity",
    Icon: PerplexityIcon,
    url: PERPLEXITY_URL,
    first: "Plugins → Benutzerdefiniert → MCP-Connector.",
    third: "Per OAuth verbinden.",
  },
] as const;

const iconButtonClass =
  "inline-flex size-8 items-center justify-center rounded-full border border-[#0D0D0D]/20 bg-card text-[#0D0D0D] transition-colors hover:bg-[#0D0D0D] hover:text-white aria-pressed:bg-[#0D0D0D] aria-pressed:text-white aria-pressed:ring-2 aria-pressed:ring-accent/25";
const actionButtonClass =
  "inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0D0D0D] px-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#242424]";

type Guide = (typeof guides)[number]["name"] | "other";

export function PublicConnect({ mcpUrl }: { mcpUrl: string }) {
  const [panel, setPanel] = useState<{ active: Guide | null; rendered: Guide | null }>({
    active: null,
    rendered: null,
  });
  const [copied, setCopied] = useState(false);

  const guide = guides.find(({ name }) => name === panel.rendered);
  const prompt = `Lies ${new URL("/get-started.md", mcpUrl).href} und richte den Tax-Tracker MCP-Server ein.`;
  const activeGuide = panel.active;
  const schemeMatch = /^(https?:\/\/)(.*)$/.exec(mcpUrl);

  function toggleGuide(target: Guide) {
    setCopied(false);
    setPanel((current) =>
      current.active === target ? { ...current, active: null } : { active: target, rendered: target },
    );
  }

  useEffect(() => {
    const openChatGpt = () => setPanel({ active: "ChatGPT", rendered: "ChatGPT" });
    const syncFromHash = () => {
      if (window.location.hash === "#public-server") openChatGpt();
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    window.addEventListener(OPEN_CHATGPT_SETUP_EVENT, openChatGpt);
    return () => {
      window.removeEventListener("hashchange", syncFromHash);
      window.removeEventListener(OPEN_CHATGPT_SETUP_EVENT, openChatGpt);
    };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  function copyText(text: string) {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => {},
    );
  }

  return (
    <section id="public-server" aria-labelledby="public-server-titel" className="border-y bg-card py-20 sm:py-28">
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <div className="max-w-[40rem]">
          <h2
            id="public-server-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            In 3 Schritten verbunden<span className="text-accent">.</span>
          </h2>
        </div>

        <ol className="mt-12 grid md:grid-cols-3">
          <li className="flex min-w-0 flex-col gap-2.5 pb-8 md:pr-6 md:pb-0 lg:pr-8">
            <div className="flex flex-col gap-1.5">
              <span
                aria-hidden="true"
                className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent"
              >
                01
              </span>
              <div>
                <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-2 gap-y-2.5">
                  <h3 className="flex min-h-8 items-center text-lg leading-snug font-semibold tracking-[-0.01em]">
                    Connector eintragen
                  </h3>
                  <div className="flex shrink-0 items-center gap-1">
                    <a
                      href={claudeConnectorUrl(mcpUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Zu Claude hinzufügen"
                      title="Zu Claude hinzufügen"
                      className="inline-flex size-8 items-center justify-center rounded-full border border-[#D97757]/30 bg-card text-[#D97757] transition-colors hover:border-[#D97757] hover:bg-[#D97757] hover:text-white"
                    >
                      <ClaudeIcon aria-hidden="true" className="size-4" />
                    </a>
                    {guides.map(({ name, Icon }) => (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={activeGuide === name}
                        aria-label={`${name}-Anleitung`}
                        title={`${name}-Anleitung`}
                        onClick={() => toggleGuide(name)}
                        className={iconButtonClass}
                      >
                        <Icon aria-hidden="true" className="size-4" />
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-pressed={activeGuide === "other"}
                      aria-label="Andere KI"
                      title="Andere KI"
                      onClick={() => toggleGuide("other")}
                      className={iconButtonClass}
                    >
                      <Ellipsis className="size-4" />
                    </button>
                  </div>
                </div>

                <div
                  aria-hidden={activeGuide === null}
                  className={cn(
                    "grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none",
                    activeGuide ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div className="overflow-hidden">
                    {guide && (
                      <div
                        key={guide.name}
                        className="pt-2.5 transition duration-200 ease-out motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0"
                      >
                        <a
                          href={guide.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => copyText(mcpUrl)}
                          className={actionButtonClass}
                        >
                          {copied ? (
                            <>
                              <Check aria-hidden="true" className="size-4" />
                              Adresse kopiert · {guide.name} öffnen
                            </>
                          ) : (
                            <>
                              Adresse kopieren &amp; {guide.name} öffnen
                              <ArrowUpRight aria-hidden="true" className="size-4" />
                            </>
                          )}
                        </a>
                        <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-sm leading-snug text-muted-foreground marker:font-semibold marker:text-accent">
                          <li>{guide.first}</li>
                          <li>Name „Tax-Tracker“ &amp; kopierte Adresse einfügen.</li>
                          <li>{guide.third}</li>
                        </ol>
                      </div>
                    )}

                    {panel.rendered === "other" && (
                      <div
                        key="other"
                        className="pt-2.5 transition duration-200 ease-out motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0"
                      >
                        <button type="button" onClick={() => copyText(prompt)} className={actionButtonClass}>
                          {copied ? (
                            <>
                              <Check aria-hidden="true" className="size-4" />
                              Prompt kopiert · im Agent einfügen
                            </>
                          ) : (
                            <>
                              <Copy aria-hidden="true" className="size-4" />
                              Setup-Prompt kopieren
                            </>
                          )}
                        </button>
                        <div className="mt-2.5 space-y-1.5 text-sm leading-snug text-muted-foreground">
                          <p>
                            Für Claude Code, Codex &amp; Co. – oder direkt:{" "}
                            <a
                              href={cursorConnectorUrl(mcpUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-accent hover:underline"
                            >
                              Cursor
                            </a>
                            {" · "}
                            <a
                              href={vscodeConnectorUrl(mcpUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-accent hover:underline"
                            >
                              VS Code
                            </a>
                          </p>
                          <p>
                            Andere Chat-App? Adresse unten als{" "}
                            <strong className="font-medium text-foreground">MCP-Server (OAuth)</strong> eintragen.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex h-11 min-w-0 items-center gap-1.5 rounded-lg border border-border bg-background pr-1.5 pl-3.5">
              <code className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)] font-mono text-[13px] whitespace-nowrap text-foreground">
                {schemeMatch ? (
                  <>
                    <span className="text-muted-foreground">{schemeMatch[1]}</span>
                    {schemeMatch[2]}
                  </>
                ) : (
                  mcpUrl
                )}
              </code>
              <CopyButton text={mcpUrl} label="Connector-Adresse kopieren" variant="icon" />
            </div>
          </li>

          <li className="flex min-w-0 flex-col gap-2.5 border-t border-border py-8 md:border-t-0 md:border-l md:px-6 md:py-0 lg:px-8">
            <div className="flex flex-col gap-1.5">
              <span
                aria-hidden="true"
                className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent/30"
              >
                02
              </span>
              <h3 className="flex min-h-8 items-center text-lg leading-snug font-semibold tracking-[-0.01em]">
                Bei Tax-Tracker anmelden
              </h3>
            </div>
            <ul aria-label="Geplante Anmeldemöglichkeiten" className="flex flex-col gap-2.5">
              <li
                className={cn(
                  inter.className,
                  "flex h-11 items-center justify-center gap-2.5 rounded-lg border border-[#DADCE0] bg-white px-3.5 text-sm leading-5 font-medium text-[#1F1F1F] shadow-[0_1px_2px_rgba(0,0,0,0.05)] select-none",
                )}
              >
                <GoogleIcon aria-hidden="true" className="size-[18px] shrink-0" />
                Mit Google anmelden
              </li>
              <li
                className={cn(
                  inter.className,
                  "flex h-11 items-center justify-center gap-2.5 rounded-lg border border-black bg-black px-3.5 text-sm leading-5 font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] select-none",
                )}
              >
                <OpenaiIcon aria-hidden="true" className="size-[18px] shrink-0" />
                Mit ChatGPT anmelden
              </li>
            </ul>
          </li>

          <li className="flex min-w-0 flex-col gap-2.5 border-t border-border pt-8 md:border-t-0 md:border-l md:pt-0 md:pl-6 lg:pl-8">
            <div className="flex flex-col gap-1.5">
              <span
                aria-hidden="true"
                className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent/30"
              >
                03
              </span>
              <h3 className="flex min-h-8 items-center text-lg leading-snug font-semibold tracking-[-0.01em]">
                Zertifikat hochladen
              </h3>
            </div>
            <div>
              <p className="flex h-11 items-center gap-2 rounded-lg border border-border bg-background px-3.5">
                <LockKeyhole aria-hidden="true" className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 truncate font-mono text-sm text-muted-foreground">
                  elster_zertifikat_2025.pfx
                </span>
              </p>
              <div className="mt-2.5 text-xs">
                <Link
                  href="/app/zertifikate"
                  className="text-muted-foreground underline decoration-border hover:text-foreground"
                >
                  In der Web-App
                </Link>
              </div>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
