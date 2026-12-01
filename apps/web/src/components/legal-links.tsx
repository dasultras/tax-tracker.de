import Link from "next/link";
import { loadLegalConfig } from "@/lib/legal";

const LINKS = [
  { href: "/impressum", label: "Impressum" },
  { href: "/datenschutz", label: "Datenschutz" },
] as const;

const VARIANT_CLASS = {
  default: "text-muted-foreground hover:text-foreground",
  inverted: "text-primary-muted-foreground hover:text-primary-foreground focus-visible:outline-accent-subtle",
} as const;

export async function LegalLinks({ variant = "default" }: { variant?: keyof typeof VARIANT_CLASS }) {
  const legal = await loadLegalConfig();
  if (legal.status === "unconfigured") return null;

  return (
    <nav aria-label="Rechtliches">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium">
        {LINKS.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className={`inline-block rounded-sm py-0.5 transition-colors ${VARIANT_CLASS[variant]}`}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
