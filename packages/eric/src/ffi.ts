import { dlopen, FFIType, type Pointer } from "bun:ffi";
import { existsSync } from "node:fs";
import { join } from "node:path";

const { cstring, i32, u32, ptr, u64 } = FFIType;

/** Verzeichnis mit libericapi + lib/plugins. Ueber ERIC_LIB_DIR ueberschreibbar. */
export function resolveLibDir(): string {
  const fromEnv = process.env.ERIC_LIB_DIR;
  if (fromEnv) return fromEnv;

  const version = process.env.ERIC_VERSION ?? "44.3.6.0";
  const platform = process.platform === "darwin" ? "Darwin-universal" : "Linux-x86_64";
  // vendor/ liegt im Repo-Root, dieses File in packages/eric/src/
  const candidate = join(
    import.meta.dir, "..", "..", "..",
    "vendor", "eric", `ERiC-${version}`, platform, "lib",
  );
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

/**
 * Rohe C-Bindings, 1:1 aus include/ericapi.h.
 * Alle Funktionen geben int (Fehlercode) zurueck, sofern nicht anders vermerkt.
 */
export const lib = dlopen(libraryPath(), {
  // --- Lebenszyklus ---
  EricInitialisiere: { args: [cstring, cstring], returns: i32 },
  EricBeende: { args: [], returns: i32 },
  EricEntladePlugins: { args: [], returns: i32 },

  // --- Rueckgabepuffer ---
  EricRueckgabepufferErzeugen: { args: [], returns: ptr },
  EricRueckgabepufferInhalt: { args: [ptr], returns: cstring },
  EricRueckgabepufferLaenge: { args: [ptr], returns: u32 },
  EricRueckgabepufferFreigeben: { args: [ptr], returns: i32 },

  // --- Kern: validieren / senden / drucken ---
  EricBearbeiteVorgang: {
    args: [cstring, cstring, u32, ptr, ptr, ptr, ptr],
    returns: i32,
  },
  EricCheckXML: { args: [cstring, cstring, ptr], returns: i32 },

  // --- Info / Diagnose ---
  EricVersion: { args: [ptr], returns: i32 },
  EricSystemCheck: { args: [], returns: i32 },
  EricHoleFehlerText: { args: [i32, ptr], returns: i32 },

  // --- Formale Pruefungen (billig, ohne Vorgang) ---
  EricPruefeIdentifikationsMerkmal: { args: [cstring], returns: i32 },
  EricPruefeSteuernummer: { args: [cstring], returns: i32 },
  EricPruefeBuFaNummer: { args: [cstring], returns: i32 },
  EricPruefeIBAN: { args: [cstring], returns: i32 },
  EricPruefeBIC: { args: [cstring], returns: i32 },

  // --- Hilfsfunktionen ---
  EricMakeElsterStnr: { args: [cstring, cstring, cstring, ptr], returns: i32 },
  EricFormatStNr: { args: [cstring, ptr], returns: i32 },
  EricCreateUUID: { args: [ptr], returns: i32 },
  EricHoleFinanzamtLandNummern: { args: [ptr], returns: i32 },
  EricHoleFinanzaemter: { args: [cstring, ptr], returns: i32 },
  EricHoleTestfinanzaemter: { args: [ptr], returns: i32 },

  // --- Einstellungen ---
  EricEinstellungSetzen: { args: [cstring, cstring], returns: i32 },
  EricEinstellungLesen: { args: [cstring, ptr], returns: i32 },
}).symbols;

export type { Pointer };
