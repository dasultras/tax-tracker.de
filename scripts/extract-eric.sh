#!/usr/bin/env bash
# Extrahiert die nativen ERiC-Bibliotheken aus dem SDK-Jar nach vendor/eric/.
# Die Jars liegen (gitignored) unter docs/Elster/.
set -euo pipefail

ERIC_VERSION="${ERIC_VERSION:-44.3.6.0}"
JAR_DIR="${JAR_DIR:-docs/Elster}"
OUT="${OUT:-vendor/eric}"

case "$(uname -s)" in
  Darwin) PLATFORM="Darwin-universal" ;;
  Linux)  PLATFORM="Linux-x86_64" ;;
  *)      echo "Nicht unterstuetzte Plattform: $(uname -s)" >&2; exit 1 ;;
esac

JAR="$JAR_DIR/ERiC-$ERIC_VERSION-$PLATFORM.jar"
[ -f "$JAR" ] || { echo "Jar nicht gefunden: $JAR" >&2; exit 1; }

BASE="ERiC-$ERIC_VERSION/$PLATFORM"
LIBEXT=$([ "$PLATFORM" = "Darwin-universal" ] && echo dylib || echo so)

# Nur die Plugins, die wir fuer die Einkommensteuer brauchen. Fuer weitere
# Steuerarten hier ergaenzen (Namen siehe: unzip -l "$JAR" | grep plugins).
PLUGINS=(
  "libcommonData.$LIBEXT"
  "libcheckESt_202*.$LIBEXT"
  "libcheckEUER_202*.$LIBEXT"
  "libcheckKapEStA_202*.$LIBEXT"
)

mkdir -p "$OUT"
echo "Extrahiere $PLATFORM aus $JAR ..."
unzip -o -q "$JAR" "$BASE/lib/*.$LIBEXT" "$BASE/include/*" \
  -x "$BASE/lib/plugins/*" -d "$OUT"
for p in "${PLUGINS[@]}"; do
  unzip -o -q "$JAR" "$BASE/lib/plugins/$p" -d "$OUT"
done
# Beispieldatensatz (ESt_2020.xml) fuer packages/eric/test/validate.ts
unzip -o -q "$JAR" "$BASE/Beispiel/ericdemo-python/*" -d "$OUT"

# macOS: Die Dylibs sind nur ad-hoc signiert. Ohne Entfernen des
# Quarantaeneflags verweigert Gatekeeper das dlopen mit
# "library load disallowed by system policy".
if [ "$PLATFORM" = "Darwin-universal" ]; then
  xattr -dr com.apple.quarantine "$OUT"
  echo "Quarantaeneflag entfernt (macOS/Gatekeeper)"
fi

echo "Fertig: $OUT/$BASE"
echo "  Libs:    $(find "$OUT/$BASE/lib" -maxdepth 1 -name "*.$LIBEXT" | wc -l | tr -d ' ')"
echo "  Plugins: $(find "$OUT/$BASE/lib/plugins" -name "*.$LIBEXT" | wc -l | tr -d ' ')"
