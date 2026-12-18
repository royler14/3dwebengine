#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/static/vendor"
VERSION="${OCCT_IMPORT_JS_VERSION:-0.0.23}"
BASE="https://cdn.jsdelivr.net/npm/occt-import-js@${VERSION}"

mkdir -p "$DEST"

download() {
  local url="$1"
  local out="$2"
  local min_bytes="$3"
  local tmp="${out}.tmp"
  curl -fsSL "$url" -o "$tmp"
  local size
  size="$(wc -c < "$tmp" | tr -d ' ')"
  if [[ "$size" -lt "$min_bytes" ]]; then
    echo "Downloaded file is unexpectedly small: $url ($size bytes)" >&2
    rm -f "$tmp"
    exit 1
  fi
  mv "$tmp" "$out"
}

download "$BASE/dist/occt-import-js.js" "$DEST/occt-import-js.js" 50000
download "$BASE/dist/occt-import-js.wasm" "$DEST/occt-import-js.wasm" 1000000
curl -fsSL "$BASE/LICENSE.md" -o "$DEST/license.occt-import-js.txt"

echo "Fetched occt-import-js $VERSION into $DEST"
