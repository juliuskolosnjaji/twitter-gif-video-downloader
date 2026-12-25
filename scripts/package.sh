#!/usr/bin/env bash
# Builds distributable .zip packages for Chrome and Firefox from extension/.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$ROOT_DIR/extension"
DIST_DIR="$ROOT_DIR/dist"

VERSION="$(python3 -c "import json, sys; print(json.load(open(sys.argv[1]))['version'])" "$SRC_DIR/manifest.json")"

rm -rf "$DIST_DIR"
mkdir -p "$DIST_DIR/chrome" "$DIST_DIR/firefox"

zip_dir() {
  python3 - "$1" "$2" <<'PY'
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(src):
        for name in sorted(files):
            full = os.path.join(root, name)
            zf.write(full, os.path.relpath(full, src))
PY
}

# --- Chrome package ---
for f in background.js content.js content.css offscreen.html offscreen.js popup.html popup.js icons lib manifest.json; do
  cp -r "$SRC_DIR/$f" "$DIST_DIR/chrome/"
done

CHROME_ZIP="$DIST_DIR/twitter-video-gif-downloader-chrome-v${VERSION}.zip"
zip_dir "$DIST_DIR/chrome" "$CHROME_ZIP"

# --- Firefox package (no offscreen doc, uses background-firefox.js) ---
for f in background-firefox.js content.js content.css popup.html popup.js icons lib; do
  cp -r "$SRC_DIR/$f" "$DIST_DIR/firefox/"
done
cp "$SRC_DIR/manifest-firefox.json" "$DIST_DIR/firefox/manifest.json"

FIREFOX_ZIP="$DIST_DIR/twitter-video-gif-downloader-firefox-v${VERSION}.zip"
zip_dir "$DIST_DIR/firefox" "$FIREFOX_ZIP"

echo "Built:"
echo "  $CHROME_ZIP"
echo "  $FIREFOX_ZIP"
