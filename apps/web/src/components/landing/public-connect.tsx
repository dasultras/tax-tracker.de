import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";

const CONNECTOR = "https://mcp.tax-tracker.de/mcp";
const ANMELDUNG = ["OAuth", "Passkey", "Magic Link"] as const;

export function PublicConnect() {
  return (
    <section id="public-server" aria-labelledby="public-server-titel" className="border-y bg-card py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="max-w-[40rem]">
          <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-semibold text-muted-foreground">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Geplant · Public Server im Aufbau
          </p>
          <h2
            id="public-server-titel"
            className="mt-5 text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            In 3 Schritten verbinden<span className="text-accent">.</span>
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            Ohne eigenen Server: Du verbindest Claude oder ChatGPT mit dem Public Server und arbeitest direkt im Chat.
          </p>
        </div>

        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          <li className="flex min-w-0 flex-col justify-between gap-6 rounded-2xl border bg-background p-6">
            <div>
              <span aria-hidden="true" className="font-mono text-sm font-semibold text-accent">
                01
              </span>
              <h3 className="mt-3 text-lg font-semibold tracking-[-0.01em]">Connector eintragen</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Füge die Adresse in Claude oder ChatGPT als eigenen Connector hinzu.
              </p>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl bg-primary py-1.5 pr-1.5 pl-3.5 text-primary-foreground">
              <code className="min-w-0 truncate font-mono text-sm">{CONNECTOR}</code>
              <CopyButton text={CONNECTOR} label="Connector-Adresse kopieren" />
            </div>
          </li>

          <li className="flex min-w-0 flex-col justify-between gap-6 rounded-2xl border bg-background p-6">
            <div>
              <span aria-hidden="true" className="font-mono text-sm font-semibold text-accent">
                02
              </span>
              <h3 className="mt-3 text-lg font-semibold tracking-[-0.01em]">Ohne Passwort anmelden</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Ein Passwort gibt es nicht. Du meldest dich über einen dieser Wege an.
              </p>
            </div>
            <ul className="flex flex-wrap gap-2">
              {ANMELDUNG.map((weg) => (
                <li key={weg} className="rounded-full border bg-card px-3 py-1 text-sm font-semibold">
                  {weg}
                </li>
              ))}
            </ul>
          </li>

          <li className="flex min-w-0 flex-col justify-between gap-6 rounded-2xl border bg-background p-6">
            <div>
              <span aria-hidden="true" className="font-mono text-sm font-semibold text-accent">
                03
              </span>
              <h3 className="mt-3 text-lg font-semibold tracking-[-0.01em]">Zertifikat nur in der Web-App</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Dein ELSTER-Zertifikat lädst du direkt in der Web-App hoch, nie im Chat.{" "}
                <Link href="/app/zertifikate" className="font-semibold text-accent underline hover:no-underline">
                  Zertifikate ansehen
                </Link>
              </p>
            </div>
            <p className="flex items-center gap-2 rounded-xl border bg-card px-3.5 py-2.5">
              <LockKeyhole aria-hidden="true" className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 truncate font-mono text-sm text-muted-foreground">
                elster_zertifikat_2025.pfx
              </span>
            </p>
          </li>
        </ol>
      </div>
    </section>
  );
}
