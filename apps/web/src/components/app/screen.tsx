import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

/** Kopf eines Screens: Titel in headline-lg, darunter ein Satz zum Stand. Rechts optional die Hauptaktion. */
export function ScreenHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-[1.875rem] leading-[1.2] font-bold tracking-[-0.03em]">{title}</h1>
        <p className="mt-1.5 max-w-[62ch] text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

/** Fläche für zusammengehörige Inhalte. Nicht verschachteln. */
export function Surface({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-lg border bg-card p-4 sm:p-5", className)} {...props} />;
}

export function SurfaceTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("text-lg leading-snug font-semibold tracking-[-0.01em]", className)} {...props} />;
}
