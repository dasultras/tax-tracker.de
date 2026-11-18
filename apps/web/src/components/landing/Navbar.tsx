"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const navLinks = [
  { href: "#ablauf", label: "So funktioniert es" },
  { href: "#sicherheit", label: "Sicherheit" },
  { href: "#installation", label: "Installation" },
  { href: "#faq", label: "FAQ" },
] as const;

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-4 z-40 mx-auto w-full max-w-5xl px-4 sm:px-6">
      <nav
        aria-label="Hauptnavigation"
        className="flex items-center justify-between rounded-full border border-[#EBDBE5] bg-white/92 px-3 py-2 shadow-[var(--shadow-nav)] backdrop-blur-md sm:px-5 sm:py-2.5"
      >
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-full px-2 py-1 text-[15px] font-bold tracking-[-0.02em] text-[#220B1E] transition-colors hover:text-[#6B143C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C]"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#220B1E] text-xs font-semibold text-white"
          >
            T
          </span>
          <span>Tax-Tracker</span>
        </Link>

        <div className="hidden items-center gap-7 md:flex">
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-[#70536A] transition-colors duration-150 hover:text-[#220B1E] focus-visible:rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6B143C]"
            >
              {item.label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/demo"
            className="hidden rounded-full bg-[#220B1E] px-4 py-2 text-sm font-semibold text-white transition-transform duration-150 ease-out hover:bg-[#34142E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] active:scale-[0.97] sm:inline-flex"
          >
            Web-App Mock
          </Link>

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileOpen ? "Menü schließen" : "Menü öffnen"}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#EBDBE5] bg-white text-[#220B1E] transition-colors hover:bg-[#F7E8EF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] md:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </nav>

      {mobileOpen ? (
        <div
          id="mobile-nav-menu"
          className="animate-stage-enter mt-2 rounded-[12px] border border-[#EBDBE5] bg-white p-4 shadow-[var(--shadow-card)] md:hidden"
        >
          <div className="flex flex-col gap-1">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-[8px] px-3 py-2.5 text-sm font-medium text-[#220B1E] transition-colors hover:bg-[#F7E8EF] hover:text-[#6B143C]"
              >
                {item.label}
              </a>
            ))}
            <div className="mt-2 border-t border-[#EBDBE5] pt-3">
              <Link
                href="/demo"
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center rounded-full bg-[#220B1E] px-4 py-2.5 text-sm font-semibold text-white transition-transform active:scale-[0.98]"
              >
                Web-App Mock öffnen
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
