import { TaxTrackerLogo } from "@/components/tax-tracker-logo";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await api.api.v1.health.get({ fetch: { signal: AbortSignal.timeout(3000) } }).catch(() => null);
  const isOnline = health?.data?.status === "ok";

  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-8 px-6 py-16">
      <h1>
        <TaxTrackerLogo size="lg" variant="accent" />
      </h1>
      <p className="max-w-xl text-lg leading-relaxed text-[#70536A]">
        Belege erfassen. Steuerdaten ordnen. Deine Einkommensteuererklärung vorbereiten.
      </p>
      <div className="border-l-4 border-[#6B143C] pl-5">
        <h2 className="font-semibold text-[#220B1E]">Die technische Grundlage steht.</h2>
        <p className="mt-2 text-[#70536A]">
          Die Anwendung ist noch im Aufbau. Es werden noch keine Steuerdaten erfasst oder an ELSTER übermittelt.
        </p>
      </div>
      <p className="font-mono text-sm text-[#70536A]">Backend: {isOnline ? "Erreichbar" : "Nicht erreichbar"}</p>
    </main>
  );
}
