import { dlopen, FFIType } from "bun:ffi";
import { existsSync } from "node:fs";
import { join } from "node:path";

const { cstring, i32, u32, ptr } = FFIType;

export const SDK_VERSION = "44.3.6.0";

export function resolveLibDir(): string {
  const fromEnv = process.env.ERIC_LIB_DIR;
  if (fromEnv) return fromEnv;

  const version = process.env.ERIC_VERSION ?? SDK_VERSION;
  const platform = process.platform === "darwin" ? "Darwin-universal" : "Linux-x86_64";
  const candidate = join(import.meta.dir, "..", "..", "..", "vendor", "eric", `ERiC-${version}`, platform, "lib");
  if (!existsSync(candidate)) {
    throw new Error(
      `ERiC-Bibliotheken nicht gefunden unter ${candidate}. ` +
        `Erst "bun run eric:extract" ausfuehren oder ERIC_LIB_DIR setzen.`,
    );
  }
  return candidate;
}

export function libraryPath(dir = resolveLibDir()): string {
  const ext = process.platform === "darwin" ? "dylib" : "so";
  return join(dir, `libericapi.${ext}`);
}

function loadLibrary(dir: string) {
  return dlopen(libraryPath(dir), {
    EricInitialisiere: { args: [cstring, cstring], returns: i32 },
    EricRegistriereLogCallback: { args: [ptr, u32, ptr], returns: i32 },
    EricBeende: { args: [], returns: i32 },
    EricEntladePlugins: { args: [], returns: i32 },

    EricRueckgabepufferErzeugen: { args: [], returns: ptr },
    EricRueckgabepufferInhalt: { args: [ptr], returns: ptr },
    EricRueckgabepufferLaenge: { args: [ptr], returns: u32 },
    EricRueckgabepufferFreigeben: { args: [ptr], returns: i32 },

    EricBearbeiteVorgang: {
      args: [cstring, cstring, u32, ptr, ptr, ptr, ptr],
      returns: i32,
    },
    EricCheckXML: { args: [cstring, cstring, ptr], returns: i32 },
    EricGetErrormessagesFromXMLAnswer: { args: [cstring, ptr, ptr, ptr, ptr], returns: i32 },

    EricZertifikatOeffnenAusBytes: { args: [ptr, ptr, u32, cstring], returns: i32 },
    EricHoleZertifikatEigenschaften: { args: [u32, cstring, ptr], returns: i32 },
    EricCloseHandleToCertificate: { args: [u32], returns: i32 },
    EricDekodiereDaten: { args: [u32, cstring, cstring, ptr], returns: i32 },

    EricVersion: { args: [ptr], returns: i32 },
    EricSystemCheck: { args: [], returns: i32 },
    EricHoleFehlerText: { args: [i32, ptr], returns: i32 },

    EricPruefeIdentifikationsMerkmal: { args: [cstring], returns: i32 },
    EricPruefeSteuernummer: { args: [cstring], returns: i32 },
    EricPruefeBuFaNummer: { args: [cstring], returns: i32 },
    EricPruefeIBAN: { args: [cstring], returns: i32 },
    EricPruefeBIC: { args: [cstring], returns: i32 },

    EricCreateTH: {
      args: [cstring, cstring, cstring, cstring, cstring, cstring, cstring, cstring, cstring, ptr],
      returns: i32,
    },
    EricMakeElsterStnr: { args: [cstring, cstring, cstring, ptr], returns: i32 },
    EricFormatStNr: { args: [cstring, ptr], returns: i32 },
    EricCreateUUID: { args: [ptr], returns: i32 },
    EricHoleFinanzamtLandNummern: { args: [ptr], returns: i32 },
    EricHoleFinanzaemter: { args: [cstring, ptr], returns: i32 },
    EricHoleTestfinanzaemter: { args: [ptr], returns: i32 },
    EricGetAuswahlListen: { args: [cstring, cstring, ptr], returns: i32 },

    EricEinstellungSetzen: { args: [cstring, cstring], returns: i32 },
    EricEinstellungLesen: { args: [cstring, ptr], returns: i32 },
  }).symbols;
}

let library: ReturnType<typeof loadLibrary> | undefined;

export function getLibrary(dir: string) {
  return (library ??= loadLibrary(dir));
}
