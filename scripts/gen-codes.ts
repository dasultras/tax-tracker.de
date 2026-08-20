/**
 * Generiert packages/eric/src/codes.ts aus include/eric_fehlercodes.h.
 * Aufruf: bun run scripts/gen-codes.ts <pfad/zu/eric_fehlercodes.h>
 */
const header = await Bun.file(process.argv[2]).text();

const entries: Array<{ name: string; value: number }> = [];
for (const m of header.matchAll(/^\s*(ERIC_[A-Z0-9_]+)\s*=\s*(\d+)\s*,?/gm)) {
  entries.push({ name: m[1]!, value: Number(m[2]) });
}

const out = [
  "// GENERIERT von scripts/gen-codes.ts aus include/eric_fehlercodes.h.",
  "// Nicht von Hand bearbeiten.",
  "",
  "export const ERIC = {",
  ...entries.map((e) => `  ${e.name}: ${e.value},`),
  "} as const;",
  "",
  "export type EricCode = (typeof ERIC)[keyof typeof ERIC];",
  "",
  "const NAMES: Record<number, string> = Object.fromEntries(",
  "  Object.entries(ERIC).map(([name, value]) => [value, name]),",
  ");",
  "",
  "/** Symbolischer Name zu einem Fehlercode, z.B. 610001002 -> ERIC_GLOBAL_PRUEF_FEHLER. */",
  "export function codeName(code: number): string {",
  "  return NAMES[code] ?? `UNBEKANNT_${code}`;",
  "}",
  "",
].join("\n");

await Bun.write("packages/eric/src/codes.ts", out);
console.log(`${entries.length} Fehlercodes -> packages/eric/src/codes.ts`);
