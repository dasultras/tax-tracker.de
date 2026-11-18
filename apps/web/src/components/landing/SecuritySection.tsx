import { Database, KeyRound, Lock, ShieldCheck } from "lucide-react";

const SECURITY_CARDS = [
  {
    icon: Database,
    title: "Self-Hosted SQLite & Garage S3",
    badge: "DSGVO-konform",
    body: "Datenbank und Beleg-PDFs liegen auf deinem eigenen Volume. Keine zentrale Steuer-Cloud, kein Verkauf von Finanzprofilen.",
    detail: "DATABASE_PATH · data/tax-tracker.sqlite",
  },
  {
    icon: KeyRound,
    title: "Zertifikate bleiben außerhalb des Chats",
    badge: "Strikte Grenze",
    body: "ELSTER-.pfx-Dateien und Passwörter lädst du ausschließlich über die geschützte Web-Oberfläche hoch — niemals über den KI-Kontext.",
    detail: "apps/eric · isolierter FFI-Prozess",
  },
  {
    icon: Lock,
    title: "OAuth & Passkeys ohne Passwort-Ballast",
    badge: "better-auth",
    body: "Die Web-App nutzt OAuth, Magic Links oder Passkeys. MCP-Clients erhalten nutzergebundene Access Tokens — keine Steuernummer im Prompt.",
    detail: "Origin- & Host-Validierung auf /mcp",
  },
  {
    icon: ShieldCheck,
    title: "Jeder Betrag kennt seine Herkunft",
    badge: "Auditierbar",
    body: "Jeder Wert trägt ein festes Provenance-Label, damit Belegwerte, Nutzerangaben und Server-Berechnungen sauber trennbar bleiben.",
    detail: "beleg_ref | user_stated | calculated",
  },
] as const;

export function SecuritySection() {
  return (
    <section id="sicherheit" className="mx-auto w-full max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
        <div className="max-w-2xl">
          <span className="inline-block rounded-full bg-[#F7E8EF] px-3 py-1 text-xs font-semibold text-[#6B143C]">
            Datenschutz &amp; Architektur
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-[#220B1E] sm:text-4xl">
            Deine Steuerdaten gehören dir.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[#70536A]">
            Entwickelt für maximale Kontrolle: Was sensibel ist, verlässt deinen Server nur explizit und verschlüsselt
            über die offizielle ERiC-Schnittstelle.
          </p>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
        {SECURITY_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="flex flex-col justify-between rounded-[12px] border border-[#EBDBE5] bg-white p-6 shadow-[var(--shadow-card)]"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#F7E8EF] text-[#6B143C]">
                    <Icon className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <span className="rounded-full bg-[#FAF8FB] px-3 py-1 text-[11px] font-semibold text-[#70536A] ring-1 ring-[#EBDBE5]">
                    {card.badge}
                  </span>
                </div>

                <h3 className="mt-5 text-lg font-bold tracking-[-0.02em] text-[#220B1E]">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#70536A]">{card.body}</p>
              </div>

              <div className="mt-5 rounded-[8px] border border-[#EBDBE5] bg-[#FAF8FB] px-3 py-2">
                <code className="tabular-nums-mono text-xs text-[#220B1E]">{card.detail}</code>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
