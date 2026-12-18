#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OPTIONAL=0
[[ "${1:-}" == "--optional" ]] && OPTIONAL=1

missing=()
command -v cargo >/dev/null 2>&1 || missing+=("cargo")
command -v wasm-pack >/dev/null 2>&1 || missing+=("wasm-pack")

if [[ ${#missing[@]} -gt 0 ]]; then
  if [[ "$OPTIONAL" == "1" ]]; then
    echo "Skipping IPT WASM build; missing: ${missing[*]}" >&2
    exit 0
  fi
  echo "IPT WASM build dependencies are missing: ${missing[*]}" >&2
  echo "Install Rust 1.88+ and wasm-pack, then rerun this script." >&2
  exit 2
fi

(
  cd "$ROOT/wasm/ipt"
  wasm-pack build . \
    --target no-modules \
    --out-dir ../../static/vendor/ipt-wasm \
    --release
)

test -s "$ROOT/static/vendor/ipt-wasm/ipt_wasm.js"
test -s "$ROOT/static/vendor/ipt-wasm/ipt_wasm_bg.wasm"

echo "Built IPT WASM into $ROOT/static/vendor/ipt-wasm"
