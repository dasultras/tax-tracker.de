import type { Entry } from "@tax-tracker/shared/contracts/entry";
import { cn } from "cn";
import { CircleDashed, FileText, Landmark, UserRound } from "lucide-react";
import { formatEuro } from "@/lib/format";

export function Amount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("font-mono font-medium whitespace-nowrap tabular-nums", className)}>{formatEuro(value)}</span>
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

const sources = {
  beleg: { icon: FileText, title: "Beleg" },
  nutzer: { icon: UserRound, title: "Angabe" },
  geschaetzt: { icon: CircleDashed, title: "Geschätzt" },
  edaten: { icon: Landmark, title: "ELSTER" },
};

export function HerkunftMark({ herkunft, className }: { herkunft: Entry["herkunft"]; className?: string }) {
  const { icon: Icon, title } = sources[herkunft];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm whitespace-nowrap",
        herkunft === "geschaetzt" ? "font-medium text-warning" : "text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {title}
    </span>
  );
}
