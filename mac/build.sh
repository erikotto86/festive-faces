#!/bin/bash
# Builds "Festive Faces.app" into mac/build. Needs Xcode's command line tools.
set -euo pipefail
cd "$(dirname "$0")"
APP="build/Festive Faces.app"
rm -rf build && mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build/icon.iconset

swiftc -O -swift-version 5 FestiveFaces.swift -o "$APP/Contents/MacOS/FestiveFaces"

swiftc -swift-version 5 icon.swift -o build/icon && build/icon build/icon.png
for n in 16 32 128 256 512; do
  sips -z $n $n build/icon.png --out build/icon.iconset/icon_${n}x${n}.png >/dev/null
  sips -z $((n*2)) $((n*2)) build/icon.png --out build/icon.iconset/icon_${n}x${n}@2x.png >/dev/null
done
iconutil -c icns build/icon.iconset -o "$APP/Contents/Resources/AppIcon.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Festive Faces</string>
  <key>CFBundleDisplayName</key><string>Festive Faces</string>
  <key>CFBundleIdentifier</key><string>io.github.erikotto86.festive-faces</string>
  <key>CFBundleExecutable</key><string>FestiveFaces</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.entertainment</string>
</dict></plist>
PLIST

rm -rf build/icon build/icon.png build/icon.iconset
codesign --force --sign - "$APP" 2>/dev/null
echo "Built: $(pwd)/$APP"
