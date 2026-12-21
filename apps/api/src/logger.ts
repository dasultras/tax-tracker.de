import { parseEnv, type LogLevel } from "@tax-tracker/shared/env";

interface LogMeta {
  service?: "photon" | "valhalla" | "openplz";
  method?: string;
  path?: string;
  status?: number;
  code?: string;
  field?: string;
  reason?: string;
  durationMs?: number;
  requestId?: string;
  rpcMethod?: string;
}

const ALLOWED_KEYS = [
  "service",
  "method",
  "path",
  "status",
  "code",
  "field",
  "reason",
  "durationMs",
  "requestId",
  "rpcMethod",
] as const;

const LEVEL_RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
let activeLevel: LogLevel = parseEnv(process.env).LOG_LEVEL;

export function isLogLevelEnabled(level: LogLevel): boolean {
  return LEVEL_RANK[level] >= LEVEL_RANK[activeLevel];
}

export function setLogLevel(level: LogLevel): void {
  activeLevel = level;
}

// INVARIANT: only allowlisted primitive values reach the log, never request bodies or Class B data
export function logEvent(level: LogLevel, event: string, meta: LogMeta = {}): void {
  if (!isLogLevelEnabled(level)) return;
  const entry: Record<string, string | number> = { time: new Date().toISOString(), level, event };
  for (const key of ALLOWED_KEYS) {
    const value = meta[key];
    if (typeof value === "string" || typeof value === "number") entry[key] = value;
  }
  console.log(JSON.stringify(entry));
}
