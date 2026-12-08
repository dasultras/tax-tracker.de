import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { extractEric } from "./extract-eric";

const encoder = new TextEncoder();

function buildZip(entries: Array<{ name: string; content: string; deflate?: boolean }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const raw = encoder.encode(entry.content);
    const payload = entry.deflate ? deflateRawSync(raw) : raw;
    const method = entry.deflate ? 8 : 0;
    const crc = crc32(raw) >>> 0;

    const local = new Uint8Array(30 + nameBytes.length + payload.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(payload, 30 + nameBytes.length);
    localParts.push(local);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, (3 << 8) | 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(38, 0o100644 << 16, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length;
  }

  const cdSize = cdParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + eocd.length);
  let cursor = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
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
    const base = "ERiC-44.3.6.0/Linux-x86_64";

    await Bun.write(
      jarPath,
      buildZip([
        { name: `${base}/lib/libericapi.so`, content: "api", deflate: true },
        { name: `${base}/lib/plugins/libcommonData.so`, content: "common", deflate: true },
        { name: `${base}/lib/plugins/libcheckESt_2025.so`, content: "est25", deflate: false },
        { name: `${base}/lib/plugins/libcheckUStVA_2025.so`, content: "skip", deflate: true },
        { name: `${base}/lizenz.pdf`, content: "%PDF", deflate: true },
        { name: `${base}/include/ericapi.h`, content: "/* h */", deflate: true },
        { name: `${base}/Beispiel/ericdemo-python/ESt_2020.xml`, content: "<Elster/>", deflate: true },
        { name: `${base}/Dokumentation/readme.txt`, content: "skip", deflate: false },
      ]),
    );

    const counts = await extractEric({ jarPath, outDir, base, libExt: "so" });
    expect(counts).toEqual({ libs: 1, plugins: 2, files: 6 });
    expect(await Bun.file(join(outDir, base, "lib/libericapi.so")).text()).toBe("api");
    expect(await Bun.file(join(outDir, base, "lizenz.pdf")).text()).toBe("%PDF");
    expect(await Bun.file(join(outDir, base, "lib/plugins/libcheckESt_2025.so")).text()).toBe("est25");
    expect(await Bun.file(join(outDir, base, "include/ericapi.h")).text()).toBe("/* h */");
    expect(await Bun.file(join(outDir, base, "Beispiel/ericdemo-python/ESt_2020.xml")).text()).toBe("<Elster/>");
    expect(existsSync(join(outDir, base, "lib/plugins/libcheckUStVA_2025.so"))).toBe(false);
    expect(existsSync(join(outDir, base, "Dokumentation/readme.txt"))).toBe(false);
  });

  it("rejects a jar without libraries for the requested version", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-eric-"));
    tempDirs.push(dir);
    const jarPath = join(dir, "other.jar");

    await Bun.write(jarPath, buildZip([{ name: "ERiC-45.2.6.0/Linux-x86_64/lib/libericapi.so", content: "api" }]));

    await expect(
      extractEric({ jarPath, outDir: join(dir, "out"), base: "ERiC-44.3.6.0/Linux-x86_64", libExt: "so" }),
    ).rejects.toThrow(/No ERiC libraries/);
  });

  it("rejects path traversal entries", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-eric-"));
    tempDirs.push(dir);
    const jarPath = join(dir, "evil.jar");
    const base = "ERiC-44.3.6.0/Linux-x86_64";

    await Bun.write(jarPath, buildZip([{ name: `${base}/include/../../../evil.txt`, content: "nope" }]));

    await expect(extractEric({ jarPath, outDir: join(dir, "out"), base, libExt: "so" })).rejects.toThrow(
      /Unsafe ZIP entry path/,
    );
  });
});
