import { useId } from "react";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { formatDate, formatEuro } from "@/lib/format";
import type { OpenEntry } from "./dashboard-state";

function Receipt({ entry, transform }: { entry: OpenEntry; transform: string }) {
  const cent = entry.payload.betrag_cent;
  const amount = cent !== undefined ? formatEuro(cent / 100) : entry.datum ? formatDate(entry.datum) : "";
  return (
    <g transform={transform}>
      <rect
        width="130"
        height="144"
        rx="8"
        fill="#fff"
        stroke="var(--border)"
        className="drop-shadow-[1px_4px_5px_#3b092020]"
      />
      <foreignObject x="13" y="12" width="104" height="77">
        <div className="text-[11px] leading-4 font-extrabold text-accent">Beleg</div>
        <div className="mt-2 truncate text-[14px] leading-5 font-bold text-foreground">{entry.titel}</div>
        <div className="mt-1 truncate font-mono text-[15px] leading-5 font-bold tracking-tight text-accent">
          {amount}
        </div>
      </foreignObject>
    </g>
  );
}

export function ReceiptTray({
  jahr,
  current,
  behind,
  complete,
  tucking,
}: {
  jahr: SupportedTaxYear;
  current?: OpenEntry;
  behind?: OpenEntry;
  complete: boolean;
  tucking: boolean;
}) {
  const clip = useId();
  return (
    <svg
      viewBox={current || complete ? "32 0 256 210" : "32 48 256 178"}
      aria-hidden="true"
      className="w-full max-w-40 place-self-center overflow-visible sm:max-w-72 lg:max-w-80"
    >
      <defs>
        <clipPath id={clip}>
          <rect x="0" y="-20" width="320" height="194" />
        </clipPath>
      </defs>
      <ellipse cx="161" cy="189" rx="99" ry="5" fill="#45112c" opacity=".14" className="blur-[4px]" />
      <path d="M66 142 75 94Q77 84 87 84h45q7 0 11 5l7 7h90q9 0 11 9l6 37Z" fill="#42112e" />
      <g clipPath={`url(#${clip})`}>
        {behind && <Receipt entry={behind} transform="translate(118 35) rotate(12 65 70)" />}
        {current ? (
          <g key={current.id} className={tucking ? "receipt-tuck" : "receipt-front"}>
            <Receipt
              entry={current}
              transform={behind ? "translate(72 19) rotate(-8 65 70)" : "translate(96 20) rotate(-3 65 70)"}
            />
          </g>
        ) : complete ? (
          <g className="receipt-stamp">
            <circle cx="161" cy="74" r="52" fill="#fff" />
            <circle cx="161" cy="74" r="44" fill="var(--success)" />
            <path
              d="m140 75 14 14 28-31"
              fill="none"
              stroke="#fff"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : null}
      </g>
      <path
        d="M57 131q-2-9 7-9h54q6 0 10 5l7 8h51l9-10q3-3 8-3h55q9 0 7 9l-9 48q-1 8-11 8H78q-9 0-11-8Z"
        fill="var(--accent)"
        className="drop-shadow-[0_3px_0_#45112c]"
      />
      <path
        d="M59 130q-1-6 6-6h52q6 0 9 5l7 8h54l9-10q3-3 8-3h54q6 0 5 6"
        fill="none"
        stroke="#a74974"
        strokeWidth="2"
      />
      <rect x="130" y="147" width="62" height="28" rx="5" fill="#50102e" stroke="#a74974" />
      <rect x="134" y="150" width="54" height="22" rx="3" fill="var(--accent-subtle)" />
      <text x="161" y="166" textAnchor="middle" className="fill-accent font-mono text-[14px] font-bold">
        {jahr}
      </text>
    </svg>
  );
}
