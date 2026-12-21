"use client";

import { cn } from "cn";
import { ArrowUpRight, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import {
  CHATGPT_PLUGINS_URL,
  ChatGptIcon,
  ClaudeIcon,
  OPEN_CHATGPT_SETUP_EVENT,
  claudeConnectorUrl,
} from "@/components/landing/assistant-links";

type Guide = "chatgpt" | "other";

export function PublicConnect({ mcpUrl, inApp = false }: { mcpUrl: string; inApp?: boolean }) {
  const [panel, setPanel] = useState<{ active: Guide | null; rendered: Guide | null }>({
    active: null,
    rendered: null,
  });
  const [copied, setCopied] = useState(false);

  const StepTitle = inApp ? "h2" : "h3";
  const activeGuide = panel.active;
  const schemeMatch = /^(https?:\/\/)(.*)$/.exec(mcpUrl);

  function toggleGuide(target: Guide) {
    setPanel((current) =>
      current.active === target ? { ...current, active: null } : { active: target, rendered: target },
    );
  }

  useEffect(() => {
    const openChatGpt = () => setPanel({ active: "chatgpt", rendered: "chatgpt" });
    const syncFromHash = () => {
      if (window.location.hash === "#verbinden") openChatGpt();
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

  function copyOnOpen() {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(mcpUrl).then(
      () => setCopied(true),
      () => {},
    );
  }

  return (
    <section
      id="verbinden"
      aria-labelledby={inApp ? undefined : "verbinden-titel"}
      className={inApp ? undefined : "border-y bg-card py-20 sm:py-28"}
    >
      <div className={inApp ? undefined : "mx-auto max-w-[80rem] px-5 sm:px-8"}>
        {!inApp && (
          <h2
            id="verbinden-titel"
            className="max-w-[40rem] text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            In 2 Schritten verbunden<span className="text-accent">.</span>
          </h2>
        )}

        <ol className={cn("grid md:grid-cols-2", !inApp && "mt-10")}>
          <li className="flex min-w-0 flex-col gap-5 pb-8 md:pr-8 md:pb-0">
            <span
              aria-hidden="true"
              className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent"
            >
              01
            </span>
            <div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <StepTitle className="text-lg font-semibold tracking-[-0.01em]">
                  {inApp ? "Connector eintragen" : "Trag die MCP-Adresse deiner Instanz ein"}
                </StepTitle>
                <div className="flex shrink-0 items-center gap-1.5">
                  <a
                    href={claudeConnectorUrl(mcpUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Zu Claude hinzufügen"
                    title="Zu Claude hinzufügen"
                    className="inline-flex size-8 items-center justify-center rounded-full border border-[#D97757]/30 bg-card text-[#D97757] transition-colors hover:border-[#D97757] hover:bg-[#D97757] hover:text-white"
                  >
                    <ClaudeIcon className="size-4" />
                  </a>
                  <button
                    type="button"
                    aria-pressed={activeGuide === "chatgpt"}
                    aria-label="ChatGPT-Anleitung"
                    title="ChatGPT-Anleitung"
                    onClick={() => toggleGuide("chatgpt")}
                    className={cn(
                      "inline-flex size-8 items-center justify-center rounded-full border transition-colors",
                      activeGuide === "chatgpt"
                        ? "border-[#0D0D0D] bg-[#0D0D0D] text-white ring-2 ring-accent/25"
                        : "border-[#0D0D0D]/20 bg-card text-[#0D0D0D] hover:border-[#0D0D0D] hover:bg-[#0D0D0D] hover:text-white",
                    )}
                  >
                    <ChatGptIcon className="size-4" />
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
                  {panel.rendered === "chatgpt" && (
                    <div
                      key="chatgpt"
                      className="pt-3 transition duration-200 ease-out motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0"
                    >
                      <a
                        href={CHATGPT_PLUGINS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={copyOnOpen}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0D0D0D] px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#242424]"
                      >
                        {copied ? (
                          <>
                            <Check aria-hidden="true" className="size-4" />
                            Adresse kopiert · ChatGPT öffnen
                          </>
                        ) : (
                          <>
                            Adresse kopieren &amp; ChatGPT öffnen
                            <ArrowUpRight aria-hidden="true" className="size-4" />
                          </>
                        )}
                      </a>
                      <ol className="mt-3 space-y-1.5 text-sm leading-snug text-muted-foreground">
                        <li className="flex gap-2">
                          <span aria-hidden="true" className="pt-0.5 font-mono text-xs font-semibold text-accent">
                            1.
                          </span>
                          <span>
                            Oben rechts auf <strong className="font-medium text-foreground">„+“</strong> und{" "}
                            <strong className="font-medium text-foreground">
                              „Benutzerdefinierten MCP-Server hinzufügen“
                            </strong>{" "}
                            klicken.
                          </span>
                        </li>
                        <li className="flex gap-2">
                          <span aria-hidden="true" className="pt-0.5 font-mono text-xs font-semibold text-accent">
                            2.
                          </span>
                          <span>
                            Als Namen <strong className="font-medium text-foreground">„Tax-Tracker“</strong> eintragen
                            und die kopierte Adresse einfügen.
                          </span>
                        </li>
                        <li className="flex gap-2">
                          <span aria-hidden="true" className="pt-0.5 font-mono text-xs font-semibold text-accent">
                            3.
                          </span>
                          <span>
                            <strong className="font-medium text-foreground">„OAuth“</strong> wählen und mit{" "}
                            <strong className="font-medium text-foreground">„Als Plugin erstellen“</strong> speichern.
                          </span>
                        </li>
                      </ol>
                    </div>
                  )}

                  {panel.rendered === "other" && (
                    <div
                      key="other"
                      className="pt-3 transition duration-200 ease-out motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0"
                    >
                      <p className="text-sm leading-snug text-muted-foreground">
                        Für andere KI-Apps mit MCP-Unterstützung (z. B. Cursor oder Codex):
                      </p>
                      <ol className="mt-2 space-y-1.5 text-sm leading-snug text-muted-foreground">
                        <li className="flex gap-2">
                          <span aria-hidden="true" className="pt-0.5 font-mono text-xs font-semibold text-accent">
                            1.
                          </span>
                          <span>
                            In den Einstellungen deiner KI einen neuen{" "}
                            <strong className="font-medium text-foreground">MCP-Server</strong> anlegen und die Adresse
                            unten einfügen.
                          </span>
                        </li>
                        <li className="flex gap-2">
                          <span aria-hidden="true" className="pt-0.5 font-mono text-xs font-semibold text-accent">
                            2.
                          </span>
                          <span>
                            Anmeldung auf <strong className="font-medium text-foreground">„OAuth“</strong> stellen – den
                            Rest erledigt der Browser.
                          </span>
                        </li>
                      </ol>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div>
              {!inApp && <p className="mb-2 text-sm font-medium">Adresse dieser Instanz</p>}
              <div className="flex min-h-12 min-w-0 items-center gap-1 rounded-xl border border-border bg-background py-1.5 pr-1.5 pl-3.5">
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
              <div className="mt-2 text-center text-xs">
                <button
                  type="button"
                  onClick={() => toggleGuide("other")}
                  className="text-muted-foreground underline decoration-border hover:text-foreground"
                >
                  {activeGuide === "other" ? "Zurück" : "Andere KI"}
                </button>
              </div>
            </div>
            {!inApp && (
              <p className="text-sm text-muted-foreground">
                Voraussetzung: eine eigene Instanz, siehe{" "}
                <a href="#installation" className="underline underline-offset-4">
                  Self-Hosting
                </a>
                .
              </p>
            )}
          </li>

          <li className="flex min-w-0 flex-col gap-5 border-t border-border py-8 md:border-t-0 md:border-l md:px-8 md:py-0">
            <span
              aria-hidden="true"
              className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent/30"
            >
              02
            </span>
            <StepTitle className="flex min-h-8 items-center text-lg font-semibold tracking-[-0.01em]">
              {inApp ? "Zugriff freigeben" : "Anmelden & freigeben"}
            </StepTitle>
            {inApp ? (
              <p>Bestätige im Browser die angefragten Berechtigungen für deinen KI-Client.</p>
            ) : (
              <>
                <p>Melde dich bei Tax-Tracker an. Prüfe die angefragten Berechtigungen und erlaube den Zugriff.</p>
                <p className="text-sm text-muted-foreground">
                  Dein ELSTER-Zertifikat brauchst du erst für die Abgabe in der{" "}
                  <Link href="/app/zertifikate" className="underline underline-offset-4">
                    Web-App
                  </Link>
                  .
                </p>
              </>
            )}
          </li>
        </ol>
      </div>
    </section>
  );
}
