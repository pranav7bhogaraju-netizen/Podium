#!/usr/bin/env bash
# Rebuilds vendor/mediapipe from the official npm package and model file.
# Only needed by developers; the shipped app already contains the output.
# Needs: Node.js + npm (for npx esbuild), curl, base64. Needs internet ONCE.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$HERE/vendor/mediapipe"
WORK="$(mktemp -d)"
VER=0.10.14
MODEL_URL="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"

cd "$WORK"
npm pack "@mediapipe/tasks-vision@$VER" >/dev/null
tar xzf mediapipe-tasks-vision-$VER.tgz
curl -sSfL -o pose_landmarker_lite.task "$MODEL_URL"

mkdir -p "$OUT"
# 1. ES module -> classic script exposing window.MPVision (file:// pages cannot import modules)
npx -y esbuild@0.24.0 package/vision_bundle.mjs --bundle --format=iife --global-name=MPVision \
  --minify --outfile="$OUT/vision_bundle.js" --log-level=warning
# 2. Emscripten loader, used as-is
cp package/wasm/vision_wasm_internal.js "$OUT/vision_wasm_internal.js"
# 3. Binaries wrapped as base64 strings in .js files (file:// pages cannot fetch() local files)
{ printf 'window.__PODIUM_WASM_B64="'; base64 -w0 package/wasm/vision_wasm_internal.wasm; printf '";\n'; } > "$OUT/vision_wasm_internal.wasm.js"
{ printf 'window.__PODIUM_POSE_B64="'; base64 -w0 pose_landmarker_lite.task; printf '";\n'; } > "$OUT/pose_landmarker_lite.task.js"
sha256sum package/wasm/vision_wasm_internal.wasm pose_landmarker_lite.task > "$OUT/SHA256SUMS.txt"
rm -rf "$WORK"
echo "vendor rebuilt in $OUT"
