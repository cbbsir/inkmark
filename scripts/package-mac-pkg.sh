#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="$ROOT_DIR/src-tauri/target/release/bundle/macos/InkMark.app"
OUT_DIR="$ROOT_DIR/release"
VERSION="0.1.0"
ARCH="$(uname -m)"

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
cp -R "$APP_PATH" "$PAYLOAD_DIR/InkMark.app"

COMPONENT_PLIST="$TMP_PKG_DIR/component.plist"
cat > "$COMPONENT_PLIST" <<'EOF'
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
    <string>InkMark.app</string>
  </dict>
</array>
</plist>
EOF

COMPONENT_PKG="$TMP_PKG_DIR/InkMark-component.pkg"
FINAL_PKG="$OUT_DIR/InkMark_${VERSION}_${ARCH}.pkg"

pkgbuild \
  --root "$PAYLOAD_DIR" \
  --component-plist "$COMPONENT_PLIST" \
  --install-location "/Applications" \
  --identifier "com.inkmark.editor" \
  --version "$VERSION" \
  "$COMPONENT_PKG"

cat > "$TMP_PKG_DIR/distribution.xml" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>InkMark ${VERSION}</title>
  <options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/>
  <domains enable_localSystem="true" enable_currentUserHome="false"/>
  <choices-outline>
    <line choice="default">
      <line choice="com.inkmark.editor"/>
    </line>
  </choices-outline>
  <choice id="default"/>
  <choice id="com.inkmark.editor" visible="false">
    <pkg-ref id="com.inkmark.editor"/>
  </choice>
  <pkg-ref id="com.inkmark.editor" version="${VERSION}" onConclusion="none">InkMark-component.pkg</pkg-ref>
</installer-gui-script>
EOF

productbuild \
  --distribution "$TMP_PKG_DIR/distribution.xml" \
  --package-path "$TMP_PKG_DIR" \
  "$FINAL_PKG"

echo "Built PKG installer: $FINAL_PKG"
ls -lh "$FINAL_PKG"
