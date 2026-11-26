import { TaxTrackerLogo, type TaxTrackerLogoVariant } from "@/components/tax-tracker-logo";

export function Brand({ variant = "accent", className }: { variant?: TaxTrackerLogoVariant; className?: string }) {
  return <TaxTrackerLogo variant={variant} size="sm" className={className} />;
}
