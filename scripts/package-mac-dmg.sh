#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="MdEditor"
APP_PATH="$ROOT_DIR/src-tauri/target/release/bundle/macos/${APP_NAME}.app"
OUT_DIR="$ROOT_DIR/release"
VERSION="0.2.0"
ARCH="$(uname -m)"

if [ ! -d "$APP_PATH" ]; then
  echo "Error: $APP_PATH not found. Run 'npm run tauri build -- --bundles app' first."
  exit 1
fi

mkdir -p "$OUT_DIR"

TMP_DMG_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DMG_DIR"' EXIT

cp -R "$APP_PATH" "$TMP_DMG_DIR/${APP_NAME}.app"
ln -s /Applications "$TMP_DMG_DIR/Applications"

FINAL_DMG="$OUT_DIR/${APP_NAME}_${VERSION}_${ARCH}.dmg"
rm -f "$FINAL_DMG"

hdiutil create \
  -volname "${APP_NAME}" \
  -srcfolder "$TMP_DMG_DIR" \
  -ov \
  -format UDZO \
  "$FINAL_DMG"

echo "Built DMG installer: $FINAL_DMG"
ls -lh "$FINAL_DMG"
