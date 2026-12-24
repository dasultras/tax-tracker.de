import { cn } from "cn";
import { Calculator, CircleDashed, FileText, Landmark, UserRound } from "lucide-react";
import { formatEuro } from "@/lib/format";
import { HERKUNFT, type Herkunft } from "@/lib/mock/tax-year";

/** Geldbetrag in JetBrains Mono mit Tabellenziffern, damit Zahlenreihen nicht verrutschen. */
export function Amount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("font-mono font-medium whitespace-nowrap tabular-nums", className)}>{formatEuro(value)}</span>
  );
}

/** ERiC-Feldkennung, z. B. `E0204402`. */
export function FieldCode({ code, className }: { code: string; className?: string }) {
  return (
    <code
      className={cn(
        "rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {code}
    </code>
  );
}

export function FreigrenzeMark({
  cent,
  freigrenzeCent,
  steuerpflichtigCent,
}: {
  cent: number;
  freigrenzeCent: number;
  steuerpflichtigCent: number;
}) {
  if (cent === 0) return null;
  const grenze = formatEuro(freigrenzeCent / 100);
  const [text, tone] =
    cent < 0
      ? ["Verlust, wird zur Verrechnung erklärt", "text-muted-foreground"]
      : steuerpflichtigCent > 0
        ? [`Freigrenze von ${grenze} erreicht: voll steuerpflichtig`, "text-warning"]
        : [`Unter der Freigrenze von ${grenze}: steuerfrei`, "text-success"];
  return <span className={cn("mt-0.5 block text-xs font-medium", tone)}>{text}</span>;
}

const HERKUNFT_ICON = {
  beleg: FileText,
  nutzer: UserRound,
  geschaetzt: CircleDashed,
  edaten: Landmark,
  berechnet: Calculator,
} as const;

/** Woher ein Wert stammt: vom Beleg, von dir, geschätzt, von ELSTER oder vom Server berechnet. */
export function HerkunftMark({ herkunft, className }: { herkunft: Herkunft | "berechnet"; className?: string }) {
  const Icon = HERKUNFT_ICON[herkunft];
  const titel = herkunft === "berechnet" ? "Berechnet" : HERKUNFT[herkunft].titel;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm whitespace-nowrap",
        herkunft === "geschaetzt" ? "font-medium text-warning" : "text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {titel}
    </span>
  );
}
