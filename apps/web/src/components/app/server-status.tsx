import { cn } from "cn";
import { connection } from "next/server";
import { api } from "@/lib/api";

/** Live-Status des Backends. Wird pro Anfrage geprüft und über Suspense nachgeladen. */
export async function ServerStatus() {
  await connection();
  const health = await api.api.v1.health.get({ fetch: { signal: AbortSignal.timeout(3000) } }).catch(() => null);
  const online = health?.data?.status === "ok";

  return (
    <p className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={cn("size-2 rounded-full", online ? "bg-success" : "bg-destructive")} />
      Server {online ? "erreichbar" : "nicht erreichbar"}
    </p>
  );
}

export function ServerStatusFallback() {
  return (
    <p className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="size-2 rounded-full bg-input" />
      Server wird geprüft
    </p>
  );
}
