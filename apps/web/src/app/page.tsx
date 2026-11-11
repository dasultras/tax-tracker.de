import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await api.api.v1.health.get({ fetch: { signal: AbortSignal.timeout(3000) } }).catch(() => null);
  const isOnline = health?.data?.status === "ok";

  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-8 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Tax-Tracker</h1>
      <p className="max-w-xl text-lg leading-relaxed text-slate-700">
        Belege erfassen. Steuerdaten ordnen. Deine Einkommensteuererklärung vorbereiten.
      </p>
      <div className="border-l-4 border-blue-700 pl-5">
        <h2 className="font-semibold">Die technische Grundlage steht.</h2>
        <p className="mt-2 text-slate-700">
          Die Anwendung ist noch im Aufbau. Es werden noch keine Steuerdaten erfasst oder an ELSTER übermittelt.
        </p>
      </div>
      <p className="text-sm text-slate-600">Backend: {isOnline ? "Erreichbar" : "Nicht erreichbar"}</p>
    </main>
  );
}
