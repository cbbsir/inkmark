#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="MdEditor"
APP_PATH="$ROOT_DIR/src-tauri/target/release/bundle/macos/${APP_NAME}.app"
OUT_DIR="$ROOT_DIR/release"
VERSION="0.2.0"
ARCH="$(uname -m)"
PKG_ID="com.mdeditor.editor.pkg"

if [ ! -d "$APP_PATH" ]; then
  echo "Error: $APP_PATH not found. Run 'npm run tauri build -- --bundles app' first."
  exit 1
fi

mkdir -p "$OUT_DIR"

# Ad-hoc sign the app bundle so macOS local launch behaves consistently
codesign --force --deep --sign - "$APP_PATH" >/dev/null 2>&1 || true

TMP_PKG_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_PKG_DIR"' EXIT

PAYLOAD_DIR="$TMP_PKG_DIR/payload"
mkdir -p "$PAYLOAD_DIR"
cp -R "$APP_PATH" "$PAYLOAD_DIR/${APP_NAME}.app"

COMPONENT_PLIST="$TMP_PKG_DIR/component.plist"
cat > "$COMPONENT_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<array>
  <dict>
    <key>BundleHasStrictIdentifier</key>
    <true/>
    <key>BundleIsRelocatable</key>
    <false/>
    <key>BundleIsVersionChecked</key>
    <true/>
    <key>BundleOverwriteAction</key>
    <string>upgrade</string>
    <key>RootRelativeBundlePath</key>
    <string>${APP_NAME}.app</string>
  </dict>
</array>
</plist>
EOF

COMPONENT_PKG="$TMP_PKG_DIR/${APP_NAME}-component.pkg"
FINAL_PKG="$OUT_DIR/${APP_NAME}_${VERSION}_${ARCH}.pkg"

pkgbuild \
  --root "$PAYLOAD_DIR" \
  --component-plist "$COMPONENT_PLIST" \
  --install-location "/Applications" \
  --identifier "$PKG_ID" \
  --version "$VERSION" \
  "$COMPONENT_PKG"

cat > "$TMP_PKG_DIR/distribution.xml" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>${APP_NAME} ${VERSION}</title>
  <options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/>
  <domains enable_localSystem="true" enable_currentUserHome="false"/>
  <choices-outline>
    <line choice="default">
      <line choice="${PKG_ID}"/>
    </line>
  </choices-outline>
  <choice id="default"/>
  <choice id="${PKG_ID}" visible="false">
    <pkg-ref id="${PKG_ID}"/>
  </choice>
  <pkg-ref id="${PKG_ID}" version="${VERSION}" onConclusion="none">${APP_NAME}-component.pkg</pkg-ref>
</installer-gui-script>
EOF

productbuild \
  --distribution "$TMP_PKG_DIR/distribution.xml" \
  --package-path "$TMP_PKG_DIR" \
  "$FINAL_PKG"

echo "Built PKG installer: $FINAL_PKG"
ls -lh "$FINAL_PKG"
