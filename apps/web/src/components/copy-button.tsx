"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

/** Kopiert `text` in die Zwischenablage und bestätigt es zwei Sekunden lang. */
export function CopyButton({
  text,
  label,
  variant = "dark",
}: {
  text: string;
  label: string;
  variant?: "dark" | "icon";
}) {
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
  const statusText = state === "copied" ? "Kopiert" : state === "failed" ? "Nicht kopiert" : "Kopieren";

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        title={state === "idle" ? label : statusText}
        className={`grid size-8 shrink-0 place-items-center rounded-lg border transition-colors focus-visible:outline-accent ${
          state === "copied"
            ? "border-accent/30 bg-accent-subtle text-accent"
            : "border-border bg-card text-accent hover:bg-accent-subtle/60"
        }`}
      >
        <Icon aria-hidden="true" className="size-3.5" />
        <span className="sr-only" aria-live="polite">
          {state === "idle" ? "" : statusText}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-primary-muted-foreground transition-colors hover:bg-primary-raised hover:text-primary-foreground focus-visible:outline-accent-subtle"
    >
      <Icon aria-hidden="true" className="size-3.5" />
      <span aria-live="polite">{statusText}</span>
    </button>
  );
}
