import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeEric, Eric, getEric } from "../src/index";

const sandbox = mkdtempSync(join(tmpdir(), "eric-lifecycle-"));
const originalCwd = process.cwd();
const originalTmpDir = process.env.TMPDIR;
const originalTestIdMode = process.env.ERIC_TEST_ID_ERLAUBT;
const workDir = join(sandbox, "work");
mkdirSync(workDir);
process.env.TMPDIR = sandbox;
process.chdir(workDir);

try {
  const first = getEric();
  const logDirectory = readdirSync(sandbox).find((entry) => entry.startsWith("eric-"));
  assert.ok(logDirectory, "Default logs must use a private temporary directory");
  const logPath = join(sandbox, logDirectory);
  assert.equal(statSync(logPath).mode & 0o077, 0);
  assert.equal(existsSync(join(workDir, "eric.log")), false);

  const unsafeCalls = [
    () => first.pruefeIdNr("86095742719\0garbage"),
    () => first.pruefeSteuernummer("9181081508155\0garbage"),
    () => first.pruefeIBAN("DE91100000000123456789\0garbage"),
    () => first.pruefeBIC("MARKDEF1100\0garbage"),
    () => first.makeElsterSteuernummer("181/815/08155\0garbage", "91", "9181"),
    () => first.makeElsterSteuernummer("181/815/08155", "91\0garbage", "9181"),
    () => first.makeElsterSteuernummer("181/815/08155", "91", "9181\0garbage"),
    () => first.checkXML("<kaputt/>\0garbage", "ESt_2020"),
    () => first.checkXML("<kaputt/>", "ESt_2020\0garbage"),
    () => first.bearbeiteVorgang("<kaputt/>\0garbage", "ESt_2020"),
    () => first.bearbeiteVorgang("<kaputt/>", "ESt_2020\0garbage"),
    () => new Eric(""),
    () => new Eric("invalid\0log"),
    () => new Eric(undefined, "invalid\0plugins"),
  ];
  for (const unsafeCall of unsafeCalls) assert.throws(unsafeCall, TypeError);

  const taxNumber = "181/815/08155";
  first.makeElsterSteuernummer(taxNumber, "91", "9181");
  assert.throws(
    () => first.makeElsterSteuernummer(taxNumber, "9", "9181"),
    (error: unknown) => error instanceof Error && !error.message.includes(taxNumber),
  );
  assert.equal(readFileSync(join(logPath, "eric.log"), "utf8").includes(taxNumber), false);
  const entriesBeforeFailure = readdirSync(sandbox).toSorted();
  assert.throws(() => new Eric(), /ERIC_GLOBAL_MEHRFACHE_INITIALISIERUNG/);
  assert.deepEqual(readdirSync(sandbox).toSorted(), entriesBeforeFailure);
  assert.ok(first.version().includes("EricVersion"));

  first.close();
  assert.equal(existsSync(logPath), false);
  const second = getEric();
  assert.notEqual(second, first);
  assert.ok(second.version().includes("EricVersion"));
  first.close();
  assert.ok(second.version().includes("EricVersion"));
  second[Symbol.dispose]();

  process.env.ERIC_TEST_ID_ERLAUBT = "true";
  const third = getEric();
  assert.notEqual(third, second);
  assert.ok(third.version().includes("EricVersion"));
  assert.equal(third.pruefeIdNr("07792563183"), true);
  closeEric();
  closeEric();
  assert.deepEqual(readdirSync(sandbox), ["work"]);

  const explicitLogDir = join(sandbox, "explicit");
  mkdirSync(explicitLogDir);
  {
    using explicit = new Eric(explicitLogDir);
    assert.ok(explicit.version().includes("EricVersion"));
  }
  assert.ok(existsSync(explicitLogDir), "Caller-owned log directories must not be deleted");
} finally {
  closeEric();
  process.chdir(originalCwd);
  if (originalTmpDir === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = originalTmpDir;
  if (originalTestIdMode === undefined) delete process.env.ERIC_TEST_ID_ERLAUBT;
  else process.env.ERIC_TEST_ID_ERLAUBT = originalTestIdMode;
  rmSync(sandbox, { recursive: true, force: true });
}

console.log("Native string, lifecycle and logging regressions passed.");
