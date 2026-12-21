import { connection } from "next/server";
import { api } from "@/lib/api";

export async function ServerStatus() {
  await connection();
  const health = await api.api.v1.health.get({ fetch: { signal: AbortSignal.timeout(3000) } }).catch(() => null);
  if (health?.data?.status === "ok") return null;

  return (
    <p role="status" className="text-destructive-strong">
      Server nicht erreichbar
    </p>
  );
}
