"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import styles from "./sign-in.module.css";

export function SignInSheet({
  count = 2,
  children,
  footer,
  outcome,
}: {
  count?: number;
  children?: ReactNode;
  footer?: ReactNode;
  outcome?: "success" | "failure";
}) {
  const rows = Math.max(1, count);
  return (
    <div
      className={styles.scene}
      data-count={count}
      style={{ "--rows": rows, "--desktop-rows": Math.ceil(rows / 2) } as CSSProperties}
    >
      <TaxTrackerLogo size="xl" className="mb-7 md:mb-[38px]" />
      <div className={styles.tray}>
        <div className={styles.slot}>
          <div className={styles.paper}>
            <div className={styles.sheet}>
              <div className={styles.corners} aria-hidden="true">
                <i />
              </div>
              {children}
            </div>
          </div>
          {outcome && (
            <div className={styles.label}>
              {outcome === "success" ? (
                <>
                  <CircleCheck className="text-accent" />
                  Angemeldet
                </>
              ) : (
                <>
                  <CircleX className="text-destructive" />
                  Nicht geklappt
                </>
              )}
            </div>
          )}
        </div>
        <div className={styles.feeder} />
        {footer}
      </div>
    </div>
  );
}

export function SignInOutcome({ result, onFinish }: { result: "success" | "failure"; onFinish: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get("signIn") === "1" && (result === "success" || !url.searchParams.has("sig"))) {
      url.searchParams.delete("signIn");
      // WHY: Next installs its history hooks in the parent effect. A synchronous replace is lost on router.refresh().
      queueMicrotask(() => history.replaceState(null, "", url));
    }
    const controller = new AbortController();
    for (const event of ["pointerdown", "keydown", "wheel"]) {
      window.addEventListener(event, onFinish, { capture: true, passive: true, signal: controller.signal });
    }
    if (!layer.current?.getAnimations().some((animation) => animation.playState !== "finished")) onFinish();
    return () => controller.abort();
  }, [onFinish, result]);
  return (
    <div
      ref={layer}
      data-outcome={result}
      className={styles.overlay}
      inert
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onFinish();
      }}
    >
      <SignInSheet outcome={result} />
    </div>
  );
}

// WHY: Next restores the original search params on back navigation, only the address bar shows that the marker is gone.
export function hasSignInMarker(): boolean {
  return typeof window === "undefined" || new URLSearchParams(location.search).get("signIn") === "1";
}

export function SignInSuccess() {
  const [playing, setPlaying] = useState(hasSignInMarker);
  const status = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (playing && status.current && !status.current.textContent) status.current.textContent = "Angemeldet";
  }, [playing]);
  return (
    <>
      <span ref={status} className="sr-only" role="status" />
      {playing && <SignInOutcome result="success" onFinish={() => setPlaying(false)} />}
    </>
  );
}
