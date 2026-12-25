#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
SDK_DIR="${ANDROID_SDK_ROOT:-/opt/android-sdk}"
BUILD_TOOLS="$SDK_DIR/build-tools/35.0.0"
PLATFORM_JAR="$SDK_DIR/platforms/android-35/android.jar"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/obj" "$BUILD_DIR/dex" "$BUILD_DIR/res_compiled" \
         "$BUILD_DIR/assets/web" "$BUILD_DIR/assets/models" "$BUILD_DIR/aar_tflite" "$BUILD_DIR/aar_api" "$BUILD_DIR/native"

# Extract TensorFlow Lite classes.jar and native .so libraries from official AARs
unzip -qo "$ANDROID_DIR/libs/tensorflow-lite.aar" -d "$BUILD_DIR/aar_tflite"
unzip -qo "$ANDROID_DIR/libs/tensorflow-lite-api.aar" -d "$BUILD_DIR/aar_api"

TFLITE_JAR="$BUILD_DIR/aar_tflite/classes.jar"
TFLITE_API_JAR="$BUILD_DIR/aar_api/classes.jar"

# Copy built web + WASM assets into APK assets/web
cp -r "$ROOT_DIR/web/dist/." "$BUILD_DIR/assets/web/"

# Copy offline Mahjong tile detection TFLite model into assets/models
cp "$ROOT_DIR/models/detector/mahjong_tiles.tflite" "$BUILD_DIR/assets/models/mahjong_tiles.tflite"

# 1. Compile Android resources
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/res_compiled/res.zip"

# 2. Link resources, manifest, and assets (-0 .tflite keeps model uncompressed for mmap!)
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$BUILD_DIR/assets" \
  -0 .tflite \
  --java "$BUILD_DIR/gen" \
  -o "$BUILD_DIR/unaligned.apk" \
  "$BUILD_DIR/res_compiled/res.zip"

# 3. Compile Java sources targeting Java 8 bytecode for maximum Android 6.0+ compatibility
javac --release 8 \
  -classpath "$PLATFORM_JAR:$TFLITE_JAR:$TFLITE_API_JAR" \
  -d "$BUILD_DIR/obj" \
  "$BUILD_DIR/gen/com/hkmahjong/lab/R.java" \
  "$ANDROID_DIR/src/com/hkmahjong/lab/PhotoProvider.java" \
  "$ANDROID_DIR/src/com/hkmahjong/lab/TileDetector.java" \
  "$ANDROID_DIR/src/com/hkmahjong/lab/LanRoomServer.java" \
  "$ANDROID_DIR/src/com/hkmahjong/lab/MainActivity.java"

# 4. Convert .class files + TFLite jars to Dalvik bytecode (classes.dex) for API 23+ (Android 6.0+)
"$BUILD_TOOLS/d8" \
  --lib "$PLATFORM_JAR" \
  --min-api 23 \
  --output "$BUILD_DIR/dex" \
  $(find "$BUILD_DIR/obj" -name '*.class') \
  "$TFLITE_JAR" \
  "$TFLITE_API_JAR"

# 5. Add classes.dex and ALL 4 CPU ABIs (arm64-v8a, armeabi-v7a, x86_64, x86) for universal device support
(cd "$BUILD_DIR/dex" && zip -q "$BUILD_DIR/unaligned.apk" classes.dex)
for ABI in arm64-v8a armeabi-v7a x86_64 x86; do
  if [ -f "$BUILD_DIR/aar_tflite/jni/$ABI/libtensorflowlite_jni.so" ]; then
    mkdir -p "$BUILD_DIR/native/lib/$ABI"
    cp "$BUILD_DIR/aar_tflite/jni/$ABI/libtensorflowlite_jni.so" "$BUILD_DIR/native/lib/$ABI/"
  fi
done
(cd "$BUILD_DIR/native" && zip -q -r "$BUILD_DIR/unaligned.apk" lib)

# 6. Zipalign with 16 KB page alignment (-P 16) for Android 15+ 16KB devices as well as older devices
"$BUILD_TOOLS/zipalign" -f -P 16 4 "$BUILD_DIR/unaligned.apk" "$BUILD_DIR/aligned.apk"

# 7. Sign APK with v1 (JAR) + v2 + v3 schemes so Android 6.0 through Android 15+ all verify cleanly
KEYSTORE="${KEYSTORE_PATH:-$ANDROID_DIR/hk-mahjong-lab.keystore}"
KEYSTORE_PASS="${KEYSTORE_PASS:-}"
KEY_PASS="${KEY_PASS:-$KEYSTORE_PASS}"
KEY_ALIAS="${KEY_ALIAS:-hkmahjong}"
if [ -z "$KEYSTORE_PASS" ]; then
  echo "ERROR: KEYSTORE_PASS environment variable is required (do not use hardcoded passwords)." >&2
  exit 1
fi
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass "$KEYSTORE_PASS" \
    -keypass "$KEY_PASS" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=HK Mahjong Lab, OU=Local, O=Local, L=HK, ST=HK, C=HK"
fi

OUT_APK="$BUILD_DIR/hk-mahjong-lab.apk"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "env:KEYSTORE_PASS" \
  --key-pass "env:KEY_PASS" \
  --min-sdk-version 23 \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

# 8. Verify APK signature across v1, v2, and v3
"$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK"
ls -lh "$OUT_APK"
