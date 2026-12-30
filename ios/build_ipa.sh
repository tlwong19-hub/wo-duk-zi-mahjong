#!/usr/bin/env bash
set -euo pipefail

# Build unsigned/sideloadable HKMahjongLab.ipa on macOS (Xcode 15/16 + XcodeGen)
# Installable on any iPhone / iPad via AltStore, SideStore, Sideloadly, or signed directly in Xcode!

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IOS_DIR="$ROOT_DIR/ios"
WEB_DIST="$ROOT_DIR/web/dist"
IOS_WEBDIST="$IOS_DIR/HKMahjongLab/WebDist"
BUILD_OUT="$IOS_DIR/build"

if [ ! -d "$WEB_DIST" ]; then
  echo "Building offline web + WASM bundle..."
  VITE_OFFLINE=1 npm run build --prefix "$ROOT_DIR/web"
fi

rm -rf "$IOS_WEBDIST" "$BUILD_OUT"
mkdir -p "$IOS_WEBDIST" "$BUILD_OUT"
cp -R "$WEB_DIST/." "$IOS_WEBDIST/"

cd "$IOS_DIR"
if ! command -v xcodegen >/dev/null 2>&1; then
  echo "Installing xcodegen via Homebrew..."
  brew install xcodegen
fi

xcodegen generate

xcodebuild \
  -project HKMahjongLab.xcodeproj \
  -scheme HKMahjongLab \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath "$BUILD_OUT/DerivedData" \
  CODE_SIGN_IDENTITY="" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=NO \
  build

APP_PATH="$BUILD_OUT/DerivedData/Build/Products/Release-iphoneos/HKMahjongLab.app"
APP_VERSION="$(node -p "require('$ROOT_DIR/web/package.json').version")"
IPA_NAME="HKMahjongLab-v${APP_VERSION}.ipa"
mkdir -p "$BUILD_OUT/Payload"
cp -R "$APP_PATH" "$BUILD_OUT/Payload/"
(cd "$BUILD_OUT" && zip -qry "$IPA_NAME" Payload)
echo "Built iOS IPA: $BUILD_OUT/$IPA_NAME"
ls -lh "$BUILD_OUT/$IPA_NAME"
