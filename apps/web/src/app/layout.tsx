import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tax-Tracker — Deutsche Einkommensteuer per MCP & ERiC",
  description:
    "Belege per Claude oder ChatGPT erfassen, deterministisch prüfen und direkt über ERiC an ELSTER übermitteln.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" className={`${plusJakartaSans.variable} ${jetBrainsMono.variable}`}>
      <body className="min-h-svh bg-[#FAF8FB] text-[#220B1E] antialiased">{children}</body>
    </html>
  );
}
