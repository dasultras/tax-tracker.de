import type { Health } from "@tax-tracker/shared/contracts/health";

export function getHealth(): Health {
  return { status: "ok" };
}
