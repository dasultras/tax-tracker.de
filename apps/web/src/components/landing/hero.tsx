"use client";

import { ClaudeIcon, OpenaiIcon } from "@dev.icons/react/mono";
import {
  HERO_BUTTON_CLASSES,
  OPEN_CHATGPT_SETUP_EVENT,
  claudeConnectorUrl,
} from "@/components/landing/assistant-links";
import { HeroPaperSlot } from "@/components/landing/hero-paper-slot";
import { Button } from "@/components/ui/button";

function openChatGptSetup() {
  window.dispatchEvent(new CustomEvent(OPEN_CHATGPT_SETUP_EVENT));
  if (window.location.hash === "#public-server") {
    document.getElementById("public-server")?.scrollIntoView();
  }
}

export function Hero({ mcpUrl }: { mcpUrl: string }) {
  return (
    <section aria-labelledby="hero-titel" className="overflow-x-clip pt-8 pb-4 sm:pt-10 sm:pb-5">
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <div className="mx-auto max-w-[60rem] text-center">
          <h1 id="hero-titel" className="text-[clamp(3rem,13vw,6rem)] leading-[0.92] font-extrabold tracking-[-0.04em]">
            Tax-Tracker<span className="text-accent">.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-[41rem] text-base leading-[1.5] text-muted-foreground sm:mt-5 sm:text-lg">
            Deine Steuererklärung im Chat. Die KI fragt nach, Tax-Tracker rechnet.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 sm:mt-7 sm:gap-4">
            <Button asChild size="xl" className={HERO_BUTTON_CLASSES.claude}>
              <a href={claudeConnectorUrl(mcpUrl)} target="_blank" rel="noopener noreferrer">
                <ClaudeIcon aria-hidden="true" className="size-4" />
                Claude
              </a>
            </Button>
            <Button asChild size="xl" className={HERO_BUTTON_CLASSES.chatgpt}>
              <a href="#public-server" onClick={openChatGptSetup}>
                <OpenaiIcon aria-hidden="true" className="size-4" />
                ChatGPT
              </a>
            </Button>
          </div>
        </div>

        <HeroPaperSlot className="mt-8 sm:mt-10" />

        <p className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-center text-xs text-muted-foreground sm:mt-8">
          <span>ELSTER-Versand mit eigener Hersteller-ID</span>
          <a href="#fn-1" className="underline decoration-border hover:text-foreground">
            Keine Steuerberatung nach StBerG
          </a>
        </p>
      </div>
    </section>
  );
}
