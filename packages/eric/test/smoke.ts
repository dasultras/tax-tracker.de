/** Kann Bun die native Lib laden, initialisieren und Version auslesen? */
import { Eric, ERIC, codeName } from "../src/index";
import { libraryPath, resolveLibDir } from "../src/ffi";

console.log("libDir :", resolveLibDir());
console.log("library:", libraryPath());

const logDir = process.env.ERIC_LOG_DIR ?? "/tmp/eric-log";
await Bun.$`mkdir -p ${logDir}`.quiet();

console.time("EricInitialisiere");
const eric = new Eric(logDir);
console.timeEnd("EricInitialisiere");

try {
  const version = eric.version();
  console.log("\n--- EricVersion (gekuerzt) ---");
  console.log(version.slice(0, 900));

  console.log("\n--- Fehlertexte ---");
  for (const code of [ERIC.ERIC_OK, ERIC.ERIC_GLOBAL_PRUEF_FEHLER, ERIC.ERIC_GLOBAL_HINWEISE]) {
    console.log(`  ${code} ${codeName(code)}: ${eric.fehlerText(code)}`);
  }
} finally {
  eric.close();
  console.log("\nEricBeende ok");
}
