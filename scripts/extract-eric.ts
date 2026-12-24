import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ZipFile } from "node:zlib";
import { SDK_VERSION } from "../packages/eric/src/ffi";

const PLUGINS = [
  "libcommonData",
  "libcheckESt_202*",
  "libcheckEUER_202*",
  "libcheckKapEStA_202*",
  "libcheckElsterDatenabholung",
  "libcheckVaSt",
];

type Target = { platform: "Darwin-universal" | "Linux-x86_64"; libExt: "dylib" | "so" };

function resolveTarget(os: NodeJS.Platform): Target {
  if (os === "darwin") return { platform: "Darwin-universal", libExt: "dylib" };
  if (os === "linux") return { platform: "Linux-x86_64", libExt: "so" };
  throw new Error(`Unsupported platform: ${os}`);
}

export async function extractEric(options: {
  jarPath: string;
  outDir: string;
  base: string;
  libExt: "dylib" | "so";
}): Promise<{ libs: number; plugins: number; files: number }> {
  const { base, jarPath, libExt, outDir } = options;
  const libPrefix = `${base}/lib/`;
  const pluginPrefix = `${libPrefix}plugins/`;
  const glob = [
    `${libPrefix}*.${libExt}`,
    ...PLUGINS.map((pattern) => `${pluginPrefix}${pattern}.${libExt}`),
    `${base}/lizenz.pdf`,
    `${base}/include/**`,
    `${base}/Beispiel/ericdemo-python/**`,
  ];

  // WHY: extract counts directories and silently skips unsafe symlinks, while files omits all links.
  const patterns = glob.map((pattern) => new Bun.Glob(pattern));
  const zip = ZipFile.openSync(jarPath);
  let entries = 0;
  let files = 0;
  let libs = 0;
  let plugins = 0;
  try {
    for (const name of zip.keys()) {
      if (!patterns.some((pattern) => pattern.match(name))) continue;
      entries++;
      if (name.endsWith("/")) continue;
      files++;
      if (name.startsWith(pluginPrefix)) plugins++;
      else if (name.startsWith(libPrefix)) libs++;
    }
  } finally {
    zip.closeSync();
  }
  if (!libs) throw new Error(`No ERiC libraries under ${libPrefix} in ${jarPath}`);

  mkdirSync(outDir, { recursive: true });
  const archive = new Bun.Archive(Bun.file(jarPath));
  const extracted = await archive.extract(outDir, { glob });
  if (extracted !== entries) throw new Error(`Skipped ZIP entries or unsafe symlinks in ${jarPath}`);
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
