import type { SVGProps } from "react";

export type TaxTrackerLogoVariant = "accent" | "primary" | "inverted";
export type TaxTrackerLogoSize = "sm" | "md" | "lg" | "xl";

const VARIANT_COLORS: Record<TaxTrackerLogoVariant, { fill: string; cutout: string; wordmarkClass: string }> = {
  accent: {
    fill: "#6B143C",
    cutout: "#FFFFFF",
    wordmarkClass: "text-[#220B1E]",
  },
  primary: {
    fill: "#220B1E",
    cutout: "#FFFFFF",
    wordmarkClass: "text-[#220B1E]",
  },
  inverted: {
    fill: "#FFFFFF",
    cutout: "#220B1E",
    wordmarkClass: "text-white",
  },
};

const LOCKUP_SIZES: Record<TaxTrackerLogoSize, { icon: number; gapClass: string; textClass: string }> = {
  sm: { icon: 24, gapClass: "gap-2", textClass: "text-base" },
  md: { icon: 32, gapClass: "gap-2.5", textClass: "text-xl" },
  lg: { icon: 44, gapClass: "gap-3.5", textClass: "text-4xl sm:text-5xl" },
  xl: {
    icon: 76,
    gapClass: "gap-[0.22em] text-[clamp(2rem,10vw,3rem)] md:text-[clamp(2.625rem,5vw,4.5rem)] [&>svg]:size-[1.06em]",
    textClass: "leading-[1.05]",
  },
};

export interface TaxTrackerMarkProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size?: number;
  variant?: TaxTrackerLogoVariant;
}

export function TaxTrackerMark({ size = 32, variant = "accent", className, ...props }: TaxTrackerMarkProps) {
  const { fill, cutout } = VARIANT_COLORS[variant];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={className}
      {...props}
    >
      <path
        d="M 14 2 L 35 2 L 58 25 L 58 54 A 8 8 0 0 1 50 62 L 14 62 A 8 8 0 0 1 6 54 L 6 10 A 8 8 0 0 1 14 2 Z"
        fill={fill}
      />
      <path d="M 42 2 L 56 2 A 2 2 0 0 1 58 4 L 58 18 Z" fill={fill} />
      <g fill={cutout}>
        <path d="M 14 6 H 22.5 V 10 H 14 V 18.5 H 10 V 10 A 4 4 0 0 1 14 6 Z" />
        <path d="M 10 54 V 45.5 H 14 V 54 H 22.5 V 58 H 14 A 4 4 0 0 1 10 54 Z" />
        <path d="M 50 58 H 41.5 V 54 H 50 V 45.5 H 54 V 54 A 4 4 0 0 1 50 58 Z" />
      </g>
      <g stroke={cutout} strokeLinecap="butt">
        <path d="M 38.64 18.38 A 7.4 8.1 0 1 0 38.64 30.02" strokeWidth="3.6" />
        <path d="M 21.7 22.175 H 34.0" strokeWidth="2.15" />
        <path d="M 21.7 26.225 H 34.0" strokeWidth="2.15" />
      </g>
      <rect x="20" y="39.4" width="24" height="3.2" rx="0.8" fill={cutout} />
      <rect x="20" y="46.0" width="16" height="3.2" rx="0.8" fill={cutout} />
    </svg>
  );
}

export interface TaxTrackerLogoProps {
  variant?: TaxTrackerLogoVariant;
  size?: TaxTrackerLogoSize;
  className?: string;
}

export function TaxTrackerLogo({ variant = "accent", size = "md", className }: TaxTrackerLogoProps) {
  const { wordmarkClass } = VARIANT_COLORS[variant];
  const { icon, gapClass, textClass } = LOCKUP_SIZES[size];

  return (
    <span className={`inline-flex items-center ${gapClass} ${className ?? ""}`.trim()}>
      <TaxTrackerMark size={icon} variant={variant} aria-hidden="true" className="shrink-0" />
      <span className={`font-sans leading-none font-extrabold tracking-[-0.03em] ${textClass} ${wordmarkClass}`}>
        Tax-Tracker
      </span>
    </span>
  );
}
