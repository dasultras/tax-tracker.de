import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignIn } from "@/components/auth/sign-in";
import { TaxTrackerLogo } from "@/components/tax-tracker-logo";

export const metadata: Metadata = { title: "Anmelden", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <div className="flex min-h-svh flex-col px-5 sm:px-8">
      <header className="mx-auto flex h-[5.25rem] w-full max-w-[76rem] items-center">
        <Link href="/" aria-label="Tax-Tracker, zur Homepage" className="rounded-full">
          <TaxTrackerLogo size="sm" />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center pb-[12svh]">
        <div className="w-full max-w-[26rem]">
          <h1 className="text-[1.875rem] leading-[1.2] font-bold tracking-[-0.03em]">Anmelden</h1>
          <p className="mt-2 mb-8 text-muted-foreground">
            Melde dich mit dem Konto an, das für deine Tax-Tracker-Instanz freigegeben ist.
          </p>
          <SignIn error={error} />
          <p className="mt-6 text-sm text-muted-foreground">
            Tax-Tracker speichert kein Passwort. Die Anmeldung läuft über den Identity Provider deiner Instanz.
          </p>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-[76rem] pb-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Zur Startseite
        </Link>
      </footer>
    </div>
  );
}
