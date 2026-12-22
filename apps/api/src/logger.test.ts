import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { isLogLevelEnabled, logEvent, setLogLevel } from "./logger";

describe("logger", () => {
  afterEach(() => {
    setLogLevel("info");
  });

  test("defaults to info and filters lower levels", () => {
    const log = spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(isLogLevelEnabled("debug")).toBe(false);
      expect(isLogLevelEnabled("info")).toBe(true);
      logEvent("debug", "hidden_phase", { durationMs: 1 });
      logEvent("info", "visible_response", { status: 200 });
      expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
        expect.objectContaining({ level: "info", event: "visible_response", status: 200 }),
      ]);
    } finally {
      log.mockRestore();
    }
  });

  test("emits debug events when debug level is enabled and keeps the allowlist", () => {
    const log = spyOn(console, "log").mockImplementation(() => {});
    try {
      setLogLevel("debug");
      expect(isLogLevelEnabled("debug")).toBe(true);
      logEvent("debug", "mcp_request", {
        method: "POST",
        durationMs: 0,
        // @ts-expect-error verifying runtime allowlist
        secret: "must-not-log",
      });
      setLogLevel("error");
      logEvent("warn", "ignored_warn");
      logEvent("error", "visible_error", { code: "E1" });
      expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
        expect.objectContaining({ level: "debug", event: "mcp_request", method: "POST", durationMs: 0 }),
        expect.objectContaining({ level: "error", event: "visible_error", code: "E1" }),
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("must-not-log");
    } finally {
      log.mockRestore();
    }
  });
});
