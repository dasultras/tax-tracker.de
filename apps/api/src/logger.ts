interface LogMeta {
  method?: string;
  path?: string;
  status?: number;
  code?: string;
  field?: string;
  reason?: string;
  durationMs?: number;
}

const ALLOWED_KEYS = ["method", "path", "status", "code", "field", "reason", "durationMs"] as const;

// INVARIANT: only allowlisted primitive values reach the log, never request bodies or Class B data
export function logEvent(level: "info" | "warn" | "error", event: string, meta: LogMeta = {}): void {
  const entry: Record<string, string | number> = { time: new Date().toISOString(), level, event };
  for (const key of ALLOWED_KEYS) {
    const value = meta[key];
    if (typeof value === "string" || typeof value === "number") entry[key] = value;
  }
  console.log(JSON.stringify(entry));
}
