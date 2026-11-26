"use client";

import { cn } from "cn";
import { FileCheck2, KeyRound, LayoutDashboard, ReceiptText, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app", label: "Übersicht", icon: LayoutDashboard },
  { href: "/app/belege", label: "Belege", icon: ReceiptText },
  { href: "/app/erklaerung", label: "Erklärung", icon: FileCheck2 },
  { href: "/app/profil", label: "Profil", icon: UserRound },
  { href: "/app/zertifikate", label: "Zertifikate", icon: KeyRound },
] as const;

/** Schwebende Pill-Navigation: am Handy unten in Daumennähe, ab `md` oben in der Kopfzeile. */
export function AppNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Bereiche"
      className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:top-3 md:bottom-auto"
    >
      <ul className="pointer-events-auto grid w-full max-w-md grid-cols-5 gap-0.5 rounded-full bg-card/85 p-1.5 shadow-[0_10px_30px_-12px_rgb(34_11_30/0.4)] backdrop-blur-md md:max-w-[25rem] lg:max-w-md">
        {TABS.map((tab) => {
          const active = tab.href === "/app" ? pathname === "/app" : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-full px-1 py-2 text-[10px] leading-[1.3] font-semibold transition-colors sm:text-[11px]",
                  active
                    ? "bg-accent-subtle text-accent"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <tab.icon aria-hidden="true" className="size-5" strokeWidth={active ? 2.25 : 1.75} />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
