import Link from "next/link";
import { CopyButton } from "@/components/copy-button";

const CLONE = `git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
docker compose up -d`;

const CONNECTOR = "https://steuer.example.de/mcp";

function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="flex items-start justify-between gap-2 rounded-xl bg-primary py-2 pr-2 pl-4 text-primary-foreground">
      <pre className="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-sm leading-relaxed">{code}</pre>
      <CopyButton text={code} label={label} />
    </div>
  );
}

export function Installation() {
  return (
    <section id="installation" aria-labelledby="installation-titel" className="py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <h2
          id="installation-titel"
          className="max-w-[20ch] text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
        >
          In drei Schritten auf deinem Server
        </h2>

        <ol className="mt-12 flex flex-col">
          <li className="grid gap-x-16 gap-y-5 border-t py-8 lg:grid-cols-12">
            <div className="flex gap-4 lg:col-span-5">
              <span aria-hidden="true" className="font-mono text-lg font-semibold text-accent">
                1
              </span>
              <div>
                <h3 className="text-xl font-semibold tracking-[-0.01em]">Server starten</h3>
                <p className="mt-2 max-w-[28rem] leading-relaxed text-muted-foreground">
                  Web-App, API und der ERiC-Dienst für ELSTER laufen zusammen als Docker-Compose-Stack.
                </p>
              </div>
            </div>
            <div className="min-w-0 lg:col-span-7">
              <CodeBlock code={CLONE} label="Befehle kopieren" />
            </div>
          </li>

          <li className="grid gap-x-16 gap-y-5 border-t py-8 lg:grid-cols-12">
            <div className="flex gap-4 lg:col-span-5">
              <span aria-hidden="true" className="font-mono text-lg font-semibold text-accent">
                2
              </span>
              <div>
                <h3 className="text-xl font-semibold tracking-[-0.01em]">Connector verbinden</h3>
                <p className="mt-2 max-w-[28rem] leading-relaxed text-muted-foreground">
                  Füge in Claude oder ChatGPT einen eigenen Connector hinzu und trag die Adresse deines Servers ein.
                  Angemeldet wirst du über OAuth, ein Passwort gibt es nicht.
                </p>
              </div>
            </div>
            <div className="min-w-0 lg:col-span-7">
              <CodeBlock code={CONNECTOR} label="Adresse kopieren" />
              <p className="mt-2.5 text-sm text-muted-foreground">
                Ersetze die Beispieladresse durch deine eigene Domain.
              </p>
            </div>
          </li>

          <li className="grid gap-x-16 gap-y-5 border-y py-8 lg:grid-cols-12">
            <div className="flex gap-4 lg:col-span-5">
              <span aria-hidden="true" className="font-mono text-lg font-semibold text-accent">
                3
              </span>
              <div>
                <h3 className="text-xl font-semibold tracking-[-0.01em]">Zertifikat hochladen</h3>
                <p className="mt-2 max-w-[28rem] leading-relaxed text-muted-foreground">
                  Dein ELSTER-Zertifikat lädst du in der Web-App hoch, nie im Chat. Danach kannst du den ersten Beleg
                  erzählen.
                </p>
              </div>
            </div>
            <div className="lg:col-span-7 lg:self-center">
              <Link href="/app/zertifikate" className="font-semibold text-accent underline hover:no-underline">
                Zertifikate in der Demo ansehen
              </Link>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
