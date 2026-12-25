"use client";

import { cn } from "cn";
import { ChevronDown, Fingerprint, KeyRound, LogOut, MessagesSquare, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useTransition } from "react";
import { usePasskeys } from "@/lib/use-passkeys";

const ACCOUNT_PAGES = [
  { href: "/app/chat", label: "Chat verbinden", icon: MessagesSquare },
  { href: "/app/profil", label: "Profil", icon: UserRound },
  { href: "/app/zertifikate", label: "ELSTER-Zertifikate", icon: KeyRound },
  { href: "/app/passkeys", label: "Passkeys", icon: Fingerprint },
] as const;

const ITEM_CLASS =
  "flex cursor-default items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-semibold outline-none select-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

export function AccountMenu({ name, email, passkeyRpId }: { name: string; email: string; passkeyRpId: string | null }) {
  const passkeys = usePasskeys(passkeyRpId);
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const pages = passkeys ? ACCOUNT_PAGES : ACCOUNT_PAGES.filter(({ href }) => href !== "/app/passkeys");
  const onAccountPage = pages.some(({ href }) => pathname.startsWith(href));

  function signOut() {
    startTransition(async () => {
      const response = await fetch("/api/auth/sign-out", { method: "POST" }).catch(() => null);
      if (response?.ok) window.location.replace("/login");
    });
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`Konto von ${name}`}
        className={cn(
          "flex min-w-0 items-center gap-2.5 rounded-full glass p-1 pr-2.5 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          onAccountPage && "ring-1 ring-accent/30",
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-xs font-bold text-accent"
        >
          {initials(name)}
        </span>
        <span className="max-w-28 truncate md:max-lg:hidden lg:max-w-48">{name}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 max-w-(--radix-dropdown-menu-content-available-width) min-w-56 rounded-lg glass p-1.5 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <DropdownMenu.Label className="truncate px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">
            {email}
          </DropdownMenu.Label>
          {pages.map((page) => (
            <DropdownMenu.Item key={page.href} asChild className={ITEM_CLASS}>
              <Link href={page.href} aria-current={pathname.startsWith(page.href) ? "page" : undefined}>
                <page.icon aria-hidden="true" />
                {page.label}
              </Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-border" />
          <DropdownMenu.Item disabled={pending} onSelect={signOut} className={cn(ITEM_CLASS, "text-muted-foreground")}>
            <LogOut aria-hidden="true" />
            Abmelden
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
