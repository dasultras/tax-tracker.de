"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

/** Kopiert `text` in die Zwischenablage und bestätigt es zwei Sekunden lang. Für dunkle Codeblöcke gestaltet. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  const Icon = state === "copied" ? Check : Copy;

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-primary-muted-foreground transition-colors hover:bg-primary-raised hover:text-primary-foreground focus-visible:outline-accent-subtle"
    >
      <Icon aria-hidden="true" className="size-3.5" />
      <span aria-live="polite">
        {state === "copied" ? "Kopiert" : state === "failed" ? "Nicht kopiert" : "Kopieren"}
      </span>
    </button>
  );
}
