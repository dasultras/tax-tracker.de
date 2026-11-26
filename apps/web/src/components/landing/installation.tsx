import {
  AppWindow,
  ArrowDown,
  ArrowDownUp,
  Calculator,
  Database,
  FileCheck2,
  Landmark,
  MessagesSquare,
  Monitor,
  Server,
} from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";

const CLONE = `git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
docker compose up -d`;

const DIENSTE = [
  { name: "Web-App (Next.js)", icon: AppWindow },
  { name: "API & Rechenkern", icon: Calculator },
  { name: "Datenbank & Belege", icon: Database },
  { name: "ERiC 44.3.6.0", icon: FileCheck2 },
] as const;

function Kante({ icon: Icon, children }: { icon: typeof ArrowDown; children: string }) {
  return (
    <p className="flex items-center justify-center gap-1.5 py-3 font-mono text-xs font-medium text-muted-foreground">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-accent" />
      {children}
    </p>
  );
}

export function Installation() {
  return (
    <section id="installation" aria-labelledby="installation-titel" className="border-b bg-card py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="max-w-[40rem]">
          <p className="text-xs font-bold tracking-[0.14em] text-accent uppercase">Self-Hosting</p>
          <h2
            id="installation-titel"
            className="mt-3 text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            Lieber auf deinem eigenen Server?
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            Web-App, API und der ERiC-Dienst für ELSTER laufen zusammen als Docker-Compose-Stack. Datenbank und Belege
            liegen dann bei dir.
          </p>
        </div>

        <div className="mt-12 grid gap-x-12 gap-y-10 lg:grid-cols-12">
          <figure className="min-w-0 rounded-2xl border bg-background p-4 sm:p-6 lg:col-span-7">
            <figcaption className="sr-only">
              Claude oder ChatGPT spricht über /mcp mit deinem Server. Zertifikat und Stammdaten gibst du nur in der
              Web-App ein. Dein Server übermittelt an ELSTER.
            </figcaption>
            <div aria-hidden="true">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 rounded-xl border bg-card px-3 py-3 text-sm font-semibold">
                    <MessagesSquare className="size-4 shrink-0 text-accent" />
                    Claude / ChatGPT
                  </p>
                  <Kante icon={ArrowDownUp}>/mcp (OAuth)</Kante>
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 rounded-xl border bg-card px-3 py-3 text-sm font-semibold">
                    <Monitor className="size-4 shrink-0 text-accent" />
                    Du im Browser
                  </p>
                  <Kante icon={ArrowDown}>Zertifikat, Stammdaten</Kante>
                </div>
              </div>

              <div className="rounded-xl border-2 border-accent/30 bg-card p-3 sm:p-4">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Server className="size-4 shrink-0 text-accent" />
                  Dein Server
                  <span className="ml-auto font-mono text-xs font-medium text-muted-foreground">Docker Compose</span>
                </p>
                <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DIENSTE.map(({ name, icon: Icon }) => (
                    <li
                      key={name}
                      className="flex items-center gap-2 rounded-lg bg-accent-subtle px-2.5 py-2.5 text-xs font-semibold sm:text-sm"
                    >
                      <Icon className="size-4 shrink-0 text-accent" />
                      {name}
                    </li>
                  ))}
                </ul>
              </div>

              <Kante icon={ArrowDown}>erst nach deiner Bestätigung</Kante>

              <p className="flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-3 text-sm font-semibold text-primary-foreground">
                <Landmark className="size-4 shrink-0" />
                ELSTER (Finanzamt)
              </p>
            </div>
          </figure>

          <div className="flex min-w-0 flex-col gap-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-2 rounded-2xl bg-primary py-3 pr-3 pl-5 text-primary-foreground">
              <pre className="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-sm leading-relaxed">{CLONE}</pre>
              <CopyButton text={CLONE} label="Befehle kopieren" />
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Geplanter Startbefehl (eine Compose-Datei liegt noch nicht im Repo). Grundlage heute: ERiC 44.3.6.0
              validiert Testdatensätze, Belegspeicher & Übermittlung sind im Aufbau.
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Dein ELSTER-Zertifikat lädst du danach in der Web-App hoch, nie im Chat.{" "}
              <Link href="/app/zertifikate" className="font-semibold text-accent underline hover:no-underline">
                Zertifikate in der Demo ansehen
              </Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
