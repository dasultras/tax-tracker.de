import { cn } from "cn";

/** Bildmarke: drei Belegzeilen, die letzte ist abgehakt. */
function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className={cn("size-7 shrink-0", className)}>
      <rect width="28" height="28" rx="8" className="fill-accent" />
      <path d="M7 9h14M7 14h9" className="stroke-accent-subtle" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path
        d="M7.5 19.2l2.6 2.4 5-5.2"
        className="stroke-accent-foreground"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-base font-bold tracking-[-0.02em]", className)}>
      <BrandMark />
      Tax-Tracker
    </span>
  );
}
