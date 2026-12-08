import { chmodSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { crc32, inflateRawSync } from "node:zlib";
import { SDK_VERSION } from "../packages/eric/src/ffi";

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

const PLUGINS = ["libcommonData", "libcheckESt_202*", "libcheckEUER_202*", "libcheckKapEStA_202*"];

const decoder = new TextDecoder();

type Target = { platform: "Darwin-universal" | "Linux-x86_64"; libExt: "dylib" | "so" };

function resolveTarget(os: NodeJS.Platform): Target {
  if (os === "darwin") return { platform: "Darwin-universal", libExt: "dylib" };
  if (os === "linux") return { platform: "Linux-x86_64", libExt: "so" };
  throw new Error(`Unsupported platform: ${os}`);
}

function safeDest(resolvedRoot: string, entryName: string): string {
  if (
    !entryName ||
    entryName.startsWith("/") ||
    entryName.includes("\\") ||
    entryName.includes("\0") ||
    entryName.split("/").includes("..")
  ) {
    throw new Error(`Unsafe ZIP entry path: ${entryName}`);
  }
  const dest = resolve(resolvedRoot, entryName);
  if (dest !== resolvedRoot && !dest.startsWith(`${resolvedRoot}${sep}`)) {
    throw new Error(`ZIP entry escapes output directory: ${entryName}`);
  }
  return dest;
}

function findEocd(view: DataView, length: number): number {
  const minOffset = Math.max(0, length - 65557);
  for (let i = length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === EOCD_SIG && i + 22 + view.getUint16(i + 20, true) === length) {
      return i;
    }
  }
  throw new Error("Invalid ZIP archive: end of central directory not found");
}

export async function extractEric(options: {
  jarPath: string;
  outDir: string;
  base: string;
  libExt: "dylib" | "so";
}): Promise<{ libs: number; plugins: number; files: number }> {
  const buf = new Uint8Array(await Bun.file(options.jarPath).arrayBuffer());
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = findEocd(view, buf.length);

  const entryCount = view.getUint16(eocd + 10, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (entryCount === 0xffff || cdOffset === 0xffffffff) {
    throw new Error("ZIP64 archives are not supported");
  }

  const resolvedOut = resolve(options.outDir);
  mkdirSync(resolvedOut, { recursive: true });

  const libPrefix = `${options.base}/lib/`;
  const pluginPrefix = `${options.base}/lib/plugins/`;
  const includePrefix = `${options.base}/include/`;
  const examplePrefix = `${options.base}/Beispiel/ericdemo-python/`;
  const pluginGlobs = PLUGINS.map((pattern) => new Bun.Glob(`${pattern}.${options.libExt}`));

  let libs = 0;
  let plugins = 0;
  let files = 0;
  let pos = cdOffset;

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(pos, true) !== CD_SIG) {
      throw new Error(`Invalid ZIP central directory entry at offset ${pos}`);
    }
    const versionMadeBy = view.getUint16(pos + 4, true);
    const method = view.getUint16(pos + 10, true);
    const expectedCrc = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const externalAttrs = view.getUint32(pos + 38, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(buf.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;

    const isLib =
      name.startsWith(libPrefix) &&
      !name.startsWith(pluginPrefix) &&
      !name.slice(libPrefix.length).includes("/") &&
      name.endsWith(`.${options.libExt}`);
    const isPlugin =
      name.startsWith(pluginPrefix) && pluginGlobs.some((glob) => glob.match(name.slice(pluginPrefix.length)));
    const isWanted =
      isLib ||
      isPlugin ||
      name === `${options.base}/lizenz.pdf` ||
      name.startsWith(includePrefix) ||
      name.startsWith(examplePrefix);
    if (!isWanted) continue;

    const dest = safeDest(resolvedOut, name);
    if (view.getUint32(localOffset, true) !== LOCAL_SIG) {
      throw new Error(`Invalid ZIP local header for ${name}`);
    }
    const lhNameLen = view.getUint16(localOffset + 26, true);
    const lhExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compressedSize);

    let data: Uint8Array;
    if (method === 0) data = raw;
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);

    if (crc32(data) >>> 0 !== expectedCrc) {
      throw new Error(`CRC mismatch for ${name}`);
    }

    mkdirSync(dirname(dest), { recursive: true });
    const isUnix = versionMadeBy >> 8 === 3;
    const unixMode = isUnix ? externalAttrs >>> 16 : 0;
    if (isUnix && (unixMode & 0o170000) === 0o120000) {
      const target = decoder.decode(data);
      const resolvedTarget = resolve(dirname(dest), target);
      if (resolvedTarget !== resolvedOut && !resolvedTarget.startsWith(`${resolvedOut}${sep}`)) {
        throw new Error(`ZIP symlink escapes output directory: ${name} -> ${target}`);
      }
      rmSync(dest, { force: true });
      symlinkSync(target, dest);
    } else {
      writeFileSync(dest, data);
      if (process.platform !== "win32" && unixMode & 0o777) {
        chmodSync(dest, unixMode & 0o777);
      }
    }

    files++;
    if (isLib) libs++;
    if (isPlugin) plugins++;
  }

  if (libs === 0) throw new Error(`No ERiC libraries under ${libPrefix} in ${options.jarPath}`);
  return { libs, plugins, files };
}

async function main() {
  const version = process.env.ERIC_VERSION || SDK_VERSION;
  const jarDir = process.env.JAR_DIR || "docs/Elster";
  const outDir = process.env.OUT || "vendor/eric";
  const { platform, libExt } = resolveTarget(process.platform);

  const jarPath = join(jarDir, `ERiC-${version}-${platform}.jar`);
  if (!existsSync(jarPath)) {
    console.error(`Jar not found: ${jarPath}`);
    process.exit(1);
  }

  const base = `ERiC-${version}/${platform}`;
  console.log(`Extracting ${platform} from ${jarPath} ...`);
  const counts = await extractEric({ jarPath, outDir, base, libExt });

  if (platform === "Darwin-universal") {
    // WHY: ERiC dylibs are ad-hoc signed; Gatekeeper blocks dlopen while com.apple.quarantine is set.
    const xattr = Bun.spawnSync(["xattr", "-dr", "com.apple.quarantine", outDir], {
      stdout: "inherit",
      stderr: "inherit",
    });
    if (xattr.exitCode !== 0) process.exit(xattr.exitCode);
    console.log("Removed quarantine attribute (macOS Gatekeeper)");
  }

  console.log(`Done: ${join(outDir, base)}`);
  console.log(`  Libs:    ${counts.libs}`);
  console.log(`  Plugins: ${counts.plugins}`);
}

if (import.meta.main) {
  await main();
}
