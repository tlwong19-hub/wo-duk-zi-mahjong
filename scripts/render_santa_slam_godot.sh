#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_DIR="$ROOT_DIR/godot-vfx/santa-sleigh-slam"
OUT_ATLAS="$ROOT_DIR/web/src/assets/vfx/santa_sleigh_slam_sheet.webp"
PREVIEW_PATH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --preview)
      PREVIEW_PATH="$2"
      shift 2
      ;;
    --out)
      OUT_ATLAS="$2"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

# Resolve Godot 4 CLI binary
if [[ -n "${GODOT_BIN:-}" && -x "$GODOT_BIN" ]]; then
  BIN="$GODOT_BIN"
elif command -v godot >/dev/null 2>&1; then
  BIN="$(command -v godot)"
elif command -v godot4 >/dev/null 2>&1; then
  BIN="$(command -v godot4)"
elif [[ -x "$HOME/.local/bin/godot" ]]; then
  BIN="$HOME/.local/bin/godot"
else
  echo "ERROR: Godot 4 CLI not found. Set GODOT_BIN or install godot4 / ~/.local/bin/godot." >&2
  exit 1
fi

TMP_FRAMES="$(mktemp -d "${TMPDIR:-/tmp}/santa_slam_frames.XXXXXX")"
trap 'rm -rf "$TMP_FRAMES"' EXIT

echo "Using Godot: $("$BIN" --version)"
echo "Rendering 42 RGBA frames to $TMP_FRAMES..."

LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a -s "-screen 0 640x480x24" \
  "$BIN" --audio-driver Dummy --rendering-driver opengl3 --quit-after 350 \
  --path "$PROJECT_DIR" \
  res://render_santa_slam.tscn \
  -- --out "$TMP_FRAMES"

mkdir -p "$(dirname "$OUT_ATLAS")"

python3 - "$TMP_FRAMES" "$OUT_ATLAS" "$PREVIEW_PATH" <<'PY'
import os, sys
from PIL import Image, ImageDraw

frames_dir, out_atlas, preview_path = sys.argv[1], sys.argv[2], sys.argv[3]
COLS, ROWS, TOTAL = 7, 6, 42
FRAME_W, FRAME_H = 448, 336

frames = []
for i in range(TOTAL):
    p = os.path.join(frames_dir, f"frame_{i:03d}.png")
    if not os.path.exists(p):
        raise SystemExit(f"Missing rendered frame: {p}")
    img = Image.open(p).convert("RGBA")
    if img.size != (FRAME_W, FRAME_H):
        img = img.resize((FRAME_W, FRAME_H), Image.Resampling.LANCZOS)
    frames.append(img)

# Verify RGBA transparency & animation presence
def alpha_stats(im):
    a = im.getchannel("A")
    mn, mx = a.getextrema()
    pixels = a.get_flattened_data() if hasattr(a, "get_flattened_data") else a.getdata()
    nz = sum(1 for v in pixels if v > 8)
    corners = [im.getpixel((0, 0))[3], im.getpixel((FRAME_W - 1, 0))[3], im.getpixel((0, FRAME_H - 1))[3], im.getpixel((FRAME_W - 1, FRAME_H - 1))[3]]
    return mn, mx, nz, corners

f11_mn, f11_mx, f11_nz, f11_corners = alpha_stats(frames[11])
f41_mn, f41_mx, f41_nz, f41_corners = alpha_stats(frames[41])
print(f"Frame 11 alpha: min={f11_mn} max={f11_mx} opaque_px={f11_nz} corners={f11_corners}")
print(f"Frame 41 alpha: min={f41_mn} max={f41_mx} opaque_px={f41_nz} corners={f41_corners}")

if any(c != 0 for c in f11_corners):
    raise SystemExit(f"FAIL: Frame 11 corners are not transparent: {f11_corners}")
if f11_nz < 1500:
    raise SystemExit(f"FAIL: Frame 11 looks empty (opaque_px={f11_nz})")
if f41_nz != 0:
    raise SystemExit(f"FAIL: Frame 41 is not completely transparent (opaque_px={f41_nz})")

# Pack into 7x6 sprite sheet
atlas = Image.new("RGBA", (COLS * FRAME_W, ROWS * FRAME_H), (0, 0, 0, 0))
for i, img in enumerate(frames):
    r, c = divmod(i, COLS)
    atlas.paste(img, (c * FRAME_W, r * FRAME_H))

quality = 82
atlas.save(out_atlas, "WEBP", quality=quality, method=6)
size_kb = os.path.getsize(out_atlas) / 1024.0
if size_kb > 650:
    quality = 74
    atlas.save(out_atlas, "WEBP", quality=quality, method=6)
    size_kb = os.path.getsize(out_atlas) / 1024.0
print(f"Saved atlas: {out_atlas} ({atlas.size[0]}x{atlas.size[1]}, q={quality}, {size_kb:.1f} KB)")

# Optional 3x2 contact sheet over emerald felt (#154532) for visual QA
if preview_path:
    os.makedirs(os.path.dirname(preview_path), exist_ok=True)
    picks = [3, 9, 11, 14, 21, 32]
    sheet = Image.new("RGBA", (3 * FRAME_W, 2 * FRAME_H), (21, 69, 50, 255))
    draw = ImageDraw.Draw(sheet)
    for k, fi in enumerate(picks):
        rr, cc = divmod(k, 3)
        ox, oy = cc * FRAME_W, rr * FRAME_H
        tile_bg = Image.new("RGBA", (FRAME_W, FRAME_H), (21, 69, 50, 255))
        tile_bg.alpha_composite(frames[fi])
        sheet.paste(tile_bg, (ox, oy))
        draw.rectangle([ox, oy, ox + FRAME_W - 1, oy + FRAME_H - 1], outline=(230, 198, 124, 180), width=2)
        draw.text((ox + 10, oy + 8), f"Frame {fi:02d} ({fi * 1000 // 30}ms)", fill=(255, 241, 196, 255))
    sheet.convert("RGB").save(preview_path, "PNG")
    print(f"Saved preview contact sheet: {preview_path}")
PY
