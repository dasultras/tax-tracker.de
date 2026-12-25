import { buildCards } from "./src/cards/bundle";
import { BLOCKED_HERSTELLER_IDS } from "@tax-tracker/shared/steuer/build-est";

const herstellerId = process.env.BUILD_ERIC_HERSTELLER_ID?.trim() ?? "";
if (herstellerId && (!/^\d{5}$/.test(herstellerId) || BLOCKED_HERSTELLER_IDS.has(herstellerId))) {
  throw new Error("BUILD_ERIC_HERSTELLER_ID must be 5 digits and not a blocked test ID");
}

await Bun.build({
  entrypoints: ["src/index.ts"],
  target: "bun",
  packages: "external",
  outdir: "dist",
  define: {
    BAKED_CARDS: JSON.stringify(await buildCards()),
    BAKED_ERIC_HERSTELLER_ID: herstellerId ? JSON.stringify(herstellerId) : "undefined",
  },
});
