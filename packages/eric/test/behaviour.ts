/**
 * Verhaltenstests: Lebenszyklus, Wiederverwendung, Nebenlaeufigkeit, Durchsatz.
 * Relevant fuer den Zuschnitt des eric-Service im Backend.
 */
import { join } from "node:path";
import { Eric, Flag } from "../src/index";
import { resolveLibDir } from "../src/ffi";

const logDir = process.env.ERIC_LOG_DIR ?? "/tmp/eric-log";
await Bun.$`mkdir -p ${logDir}`.quiet();

const xml = (await Bun.file(join(resolveLibDir(), "..", "Beispiel", "ericdemo-python", "ESt_2020.xml")).text()).replace(
  /<HerstellerID>[\s\S]*?<\/HerstellerID>/,
  "<HerstellerID>99999</HerstellerID>",
);

// 1) Initialisierungskosten
console.log("--- 1. Lebenszyklus ---");
for (let i = 1; i <= 3; i++) {
  const t0 = performance.now();
  const e = new Eric(logDir);
  const tInit = performance.now() - t0;
  const t1 = performance.now();
  const r = e.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE);
  const tVal = performance.now() - t1;
  e.close();
  console.log(`  Zyklus ${i}: init ${tInit.toFixed(0)}ms, validieren ${tVal.toFixed(0)}ms, ${r.codeName}`);
}

// 2) Doppeltes close() muss harmlos sein
console.log("\n--- 2. Idempotentes close() ---");
{
  const e = new Eric(logDir);
  e.close();
  e.close();
  console.log("  ok  zweimal close() ohne Absturz");
}

// 3) Durchsatz bei wiederverwendeter Instanz
console.log("\n--- 3. Durchsatz (eine Instanz, 50 Validierungen) ---");
{
  const e = new Eric(logDir);
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) e.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE);
  const dt = performance.now() - t0;
  console.log(`  ${dt.toFixed(0)}ms gesamt, ${(dt / 50).toFixed(1)}ms pro Validierung`);
  console.log(`  RSS: ${(process.memoryUsage.rss() / 1024 / 1024).toFixed(0)} MB`);
  e.close();
}

// 4) Nebenlaeufigkeit: FFI-Aufrufe blockieren den Event-Loop
console.log("\n--- 4. Nebenlaeufigkeit ---");
{
  const e = new Eric(logDir);
  const t0 = performance.now();
  const ergebnisse = await Promise.all(
    Array.from({ length: 10 }, async () => e.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE).codeName),
  );
  const dt = performance.now() - t0;
  const alleOk = ergebnisse.every((c) => c === "ERIC_OK");
  console.log(`  10 parallele Promises: ${dt.toFixed(0)}ms, alle ERIC_OK: ${alleOk}`);
  console.log(`  -> Aufrufe laufen seriell; die Single-Thread-API blockiert den Event-Loop.`);
  e.close();
}

// 5) Zweite Instanz bei laufender erster
console.log("\n--- 5. Zwei Instanzen gleichzeitig ---");
{
  const a = new Eric(logDir);
  try {
    const b = new Eric(logDir);
    console.log("  zweite Instanz akzeptiert (globaler Zustand wird geteilt)");
    b.close();
  } catch (err) {
    console.log(`  zweite Instanz abgelehnt: ${(err as Error).message}`);
  }
  const r = a.bearbeiteVorgang(xml, "ESt_2020", Flag.VALIDIERE);
  console.log(`  erste Instanz danach: ${r.codeName}`);
  a.close();
}
