import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { ASSISTANT_LINKS } from "@/components/landing/assistant-links";

const ANMELDUNG = ["OAuth", "Passkey", "Magic Link"] as const;

export function PublicConnect({ mcpUrl }: { mcpUrl: string }) {
  return (
    <section id="public-server" aria-labelledby="public-server-titel" className="border-y bg-card py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="max-w-[40rem]">
          <h2
            id="public-server-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            In 3 Schritten verbunden<span className="text-accent">.</span>
          </h2>
        </div>

        <ol className="mt-10 grid md:grid-cols-3">
          <li className="flex min-w-0 flex-col gap-5 pb-8 md:pr-8 md:pb-0">
            <span
              aria-hidden="true"
              className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent"
            >
              01
            </span>
            <div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <h3 className="text-lg font-semibold tracking-[-0.01em]">Connector eintragen</h3>
                <div className="flex shrink-0 items-center gap-1.5">
                  {ASSISTANT_LINKS.map(({ id, label, href, icon: Icon, iconButtonClassName }) => (
                    <a
                      key={id}
                      href={href(mcpUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      title={label}
                      className={iconButtonClassName}
                    >
                      <Icon className="size-4" />
                    </a>
                  ))}
                </div>
              </div>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Claude übernimmt die Adresse automatisch. Öffne in ChatGPT die Plugins und wähle über „+“ den Punkt „Add
                custom MCP server“. Gib als Namen „Tax-Tracker“ und die Adresse unten ein. Wähle OAuth und klicke auf
                „Create as a plugin“.
              </p>
            </div>
            <div className="mt-auto">
              <div className="flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-xl bg-primary py-1.5 pr-1.5 pl-3.5 text-primary-foreground">
                <code className="min-w-0 font-mono text-sm break-all">{mcpUrl}</code>
                <CopyButton text={mcpUrl} label="Connector-Adresse kopieren" />
              </div>
            </div>
          </li>

          <li className="flex min-w-0 flex-col gap-5 border-t border-border py-8 md:border-t-0 md:border-l md:px-8 md:py-0">
            <span
              aria-hidden="true"
              className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent/30"
            >
              02
            </span>
            <div>
              <h3 className="flex min-h-8 items-center text-lg font-semibold tracking-[-0.01em]">
                Ohne Passwort anmelden
              </h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Ein Passwort gibt es nicht. Du meldest dich über einen dieser Wege an.
              </p>
            </div>
            <ul className="mt-auto flex min-h-12 flex-wrap items-center gap-2">
              {ANMELDUNG.map((weg) => (
                <li key={weg} className="rounded-full border bg-background px-3.5 py-1.5 text-sm font-semibold">
                  {weg}
                </li>
              ))}
            </ul>
          </li>

          <li className="flex min-w-0 flex-col gap-5 border-t border-border pt-8 md:border-t-0 md:border-l md:pt-0 md:pl-8">
            <span
              aria-hidden="true"
              className="font-mono text-2xl leading-none font-bold tracking-[-0.04em] text-accent/30"
            >
              03
            </span>
            <div>
              <h3 className="flex min-h-8 items-center text-lg font-semibold tracking-[-0.01em]">
                Zertifikat nur in der Web-App
              </h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Dein ELSTER-Zertifikat lädst du direkt in der Web-App hoch, nie im Chat.{" "}
                <Link href="/app/zertifikate" className="font-semibold text-accent underline hover:no-underline">
                  Zertifikate ansehen
                </Link>
              </p>
            </div>
            <div className="mt-auto">
              <p className="flex min-h-12 items-center gap-2 rounded-xl border bg-background px-3.5 py-2.5">
                <LockKeyhole aria-hidden="true" className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 truncate font-mono text-sm text-muted-foreground">
                  elster_zertifikat_2025.pfx
                </span>
              </p>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
