import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readlinkSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createZipArchiveSync, ZipEntry } from "node:zlib";
import { SDK_VERSION } from "../packages/eric/src/ffi";
import { extractEric } from "./extract-eric";

const base = `ERiC-${SDK_VERSION}/Linux-x86_64`;

function buildZip(...entries: ZipEntry[]): Buffer {
  return Buffer.concat([...createZipArchiveSync(entries)]);
}

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("extractEric", () => {
  it("extracts libs, selected plugins, license, headers, and sample files while skipping other plugins", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-eric-"));
    tempDirs.push(dir);
    const jarPath = join(dir, "sdk.jar");
    const outDir = join(dir, "out");

    await Bun.write(
      jarPath,
      buildZip(
        ZipEntry.createSync(`${base}/lib/libericapi.so`, Buffer.from("api"), { mode: 0o755 }),
        ZipEntry.createSync(`${base}/lib/plugins/libcommonData.so`, Buffer.from("common")),
        ZipEntry.createSync(`${base}/lib/plugins/libcheckESt_2025.so`, Buffer.from("est25")),
        ZipEntry.createSync(`${base}/lib/plugins/libcheckElsterDatenabholung.so`, Buffer.from("belege")),
        ZipEntry.createSync(`${base}/lib/plugins/libcheckVaSt.so`, Buffer.from("freischaltung")),
        ZipEntry.createSync(`${base}/lib/plugins/libcheckUStVA_2025.so`, Buffer.from("skip")),
        ZipEntry.createSync(`${base}/lizenz.pdf`, Buffer.from("%PDF")),
        ZipEntry.createSync(`${base}/include/`, Buffer.alloc(0)),
        ZipEntry.createSync(`${base}/include/ericapi.h`, Buffer.from("/* h */")),
        ZipEntry.createSync(`${base}/Beispiel/ericdemo-python/ESt_2020.xml`, Buffer.from("<Elster/>")),
        ZipEntry.createSync(`${base}/Dokumentation/readme.txt`, Buffer.from("skip")),
      ),
    );

    const counts = await extractEric({ jarPath, outDir, base, libExt: "so" });
    expect(statSync(outDir).mode & 0o777).toBe(0o777 & ~process.umask());
    expect(counts).toEqual({ libs: 1, plugins: 4, files: 8 });
    expect(statSync(join(outDir, base, "lib/libericapi.so")).mode & 0o111).toBe(0o111);
    expect(await Bun.file(join(outDir, base, "lib/libericapi.so")).text()).toBe("api");
    expect(await Bun.file(join(outDir, base, "lizenz.pdf")).text()).toBe("%PDF");
    expect(await Bun.file(join(outDir, base, "lib/plugins/libcheckESt_2025.so")).text()).toBe("est25");
    expect(await Bun.file(join(outDir, base, "lib/plugins/libcheckElsterDatenabholung.so")).text()).toBe("belege");
    expect(await Bun.file(join(outDir, base, "lib/plugins/libcheckVaSt.so")).text()).toBe("freischaltung");
    expect(await Bun.file(join(outDir, base, "include/ericapi.h")).text()).toBe("/* h */");
    expect(await Bun.file(join(outDir, base, "Beispiel/ericdemo-python/ESt_2020.xml")).text()).toBe("<Elster/>");
    expect(existsSync(join(outDir, base, "lib/plugins/libcheckUStVA_2025.so"))).toBe(false);
    expect(existsSync(join(outDir, base, "Dokumentation/readme.txt"))).toBe(false);
  });

  it("rejects a jar without libraries for the requested version", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-eric-"));
    tempDirs.push(dir);
    const jarPath = join(dir, "other.jar");

    await Bun.write(
      jarPath,
      buildZip(ZipEntry.createSync("ERiC-0.0.0.0/Linux-x86_64/lib/libericapi.so", Buffer.from("api"))),
    );

    await expect(extractEric({ jarPath, outDir: join(dir, "out"), base, libExt: "so" })).rejects.toThrow(
      /No ERiC libraries/,
    );
  });

  it("counts internal symlinks but excludes directories and stale files", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-eric-"));
    tempDirs.push(dir);
    const jarPath = join(dir, "sdk.jar");
    const outDir = join(dir, "out");
    await Bun.write(join(outDir, base, "lib/stale.so"), "old");
    await Bun.write(
      jarPath,
      buildZip(
        ZipEntry.createSync(`${base}/lib/api.so`, Buffer.from("api")),
        ZipEntry.createSymlink(`${base}/lib/alias.so`, "api.so"),
        ZipEntry.createSync(`${base}/include/`, Buffer.alloc(0)),
      ),
    );

    expect(await extractEric({ jarPath, outDir, base, libExt: "so" })).toEqual({ libs: 2, plugins: 0, files: 2 });
    expect(readlinkSync(join(outDir, base, "lib/alias.so"))).toBe("api.so");
  });

  it.each([
    ["escaping symlinks", ZipEntry.createSymlink(`${base}/lib/escape.so`, "../../../../outside")],
    ["path traversal", ZipEntry.createSync(`${base}/include/../../../evil.txt`, Buffer.from("nope"))],
  ] as const)("rejects %s", async (_, entry) => {
    const dir = mkdtempSync(join(tmpdir(), "extract-eric-"));
    tempDirs.push(dir);
    const jarPath = join(dir, "evil.jar");
    await Bun.write(jarPath, buildZip(ZipEntry.createSync(`${base}/lib/api.so`, Buffer.from("api")), entry));

    await expect(extractEric({ jarPath, outDir: join(dir, "out"), base, libExt: "so" })).rejects.toThrow();
  });
});
