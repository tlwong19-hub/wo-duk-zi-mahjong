#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_DIR="$ROOT_DIR/godot-vfx/slam-studio"

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <effect_id|wave1> [--preview <contact_sheet.png>]" >&2
  exit 1
fi

EFFECT="$1"
shift
PREVIEW_PATH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --preview)
      PREVIEW_PATH="$2"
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

render_one() {
  local id="$1"
  local preview="$2"
  local impact_frame=5
  if [[ "$id" == "buddha_palm" ]]; then
    impact_frame=6
  fi

  local out_atlas="$ROOT_DIR/web/src/assets/vfx/slam_${id}_sheet.webp"
  local tmp_frames
  tmp_frames="$(mktemp -d "${TMPDIR:-/tmp}/slam_${id}.XXXXXX")"

  echo "=== [$id] Using Godot $("$BIN" --version) (impact_frame=$impact_frame) ==="
  LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a -s "-screen 0 640x480x24" \
    "$BIN" --audio-driver Dummy --rendering-driver opengl3 --quit-after 350 \
    --path "$PROJECT_DIR" \
    "res://scenes/${id}.tscn" \
    -- --out "$tmp_frames"

  mkdir -p "$(dirname "$out_atlas")"

  python3 - "$tmp_frames" "$out_atlas" "$preview" "$impact_frame" "$id" <<'PY'
import os, sys
from PIL import Image, ImageDraw

frames_dir, out_atlas, preview_path, impact_s, effect_id = sys.argv[1:6]
impact = int(impact_s)
COLS, ROWS, TOTAL = 7, 6, 42
FRAME_W, FRAME_H = 448, 336

frames = []
for i in range(TOTAL):
    p = os.path.join(frames_dir, f"frame_{i:03d}.png")
    if not os.path.exists(p):
        raise SystemExit(f"FAIL [{effect_id}]: missing rendered frame {p}")
    img = Image.open(p).convert("RGBA")
    if img.size != (FRAME_W, FRAME_H):
        img = img.resize((FRAME_W, FRAME_H), Image.Resampling.LANCZOS)
    frames.append(img)

def alpha_stats(im):
    a = im.getchannel("A")
    mn, mx = a.getextrema()
    pixels = a.get_flattened_data() if hasattr(a, "get_flattened_data") else a.getdata()
    nz = sum(1 for v in pixels if v > 8)
    corners = [
        im.getpixel((0, 0))[3],
        im.getpixel((FRAME_W - 1, 0))[3],
        im.getpixel((0, FRAME_H - 1))[3],
        im.getpixel((FRAME_W - 1, FRAME_H - 1))[3],
    ]
    return mn, mx, nz, corners

im_mn, im_mx, im_nz, im_corners = alpha_stats(frames[impact])
f41_mn, f41_mx, f41_nz, f41_corners = alpha_stats(frames[41])
print(f"[{effect_id}] Frame {impact:02d} alpha: min={im_mn} max={im_mx} opaque_px={im_nz} corners={im_corners}")
print(f"[{effect_id}] Frame 41 alpha: min={f41_mn} max={f41_mx} opaque_px={f41_nz} corners={f41_corners}")

if any(c != 0 for c in im_corners):
    raise SystemExit(f"FAIL [{effect_id}]: impact frame corners are not transparent: {im_corners}")
if im_nz < 4000:
    raise SystemExit(f"FAIL [{effect_id}]: impact frame too empty (opaque_px={im_nz})")
if f41_nz != 0:
    raise SystemExit(f"FAIL [{effect_id}]: frame 41 is not completely transparent (opaque_px={f41_nz})")

atlas = Image.new("RGBA", (COLS * FRAME_W, ROWS * FRAME_H), (0, 0, 0, 0))
for i, img in enumerate(frames):
    r, c = divmod(i, COLS)
    atlas.paste(img, (c * FRAME_W, r * FRAME_H))

quality = 82
size_kb = 9999.0
for q in (82, 76, 70):
    quality = q
    atlas.save(out_atlas, "WEBP", quality=q, method=6)
    size_kb = os.path.getsize(out_atlas) / 1024.0
    if size_kb <= 420.0:
        break

print(f"[{effect_id}] Saved atlas: {out_atlas} ({atlas.size[0]}x{atlas.size[1]}, q={quality}, {size_kb:.1f} KB)")

if preview_path:
    os.makedirs(os.path.dirname(preview_path), exist_ok=True)
    picks = [2, 4, impact, impact + 3, 18, 30]
    sheet = Image.new("RGBA", (3 * FRAME_W, 2 * FRAME_H), (21, 69, 50, 255))
    draw = ImageDraw.Draw(sheet)
    for k, fi in enumerate(picks):
        rr, cc = divmod(k, 3)
        ox, oy = cc * FRAME_W, rr * FRAME_H
        tile_bg = Image.new("RGBA", (FRAME_W, FRAME_H), (21, 69, 50, 255))
        tile_bg.alpha_composite(frames[fi])
        sheet.paste(tile_bg, (ox, oy))
        draw.rectangle([ox, oy, ox + FRAME_W - 1, oy + FRAME_H - 1], outline=(230, 198, 124, 190), width=2)
        draw.text((ox + 10, oy + 8), f"{effect_id} f{fi:02d} ({fi * 1000 // 30}ms)", fill=(255, 241, 196, 255))
    sheet.convert("RGB").save(preview_path, "PNG")
    print(f"[{effect_id}] Saved contact sheet: {preview_path}")
PY

  rm -rf "$tmp_frames"
}

if [[ "$EFFECT" == "wave1" ]]; then
  for id in buddha_palm cha_chaan_teng duck gold_bars; do
    p=""
    if [[ -n "$PREVIEW_PATH" ]]; then
      p="${PREVIEW_PATH%/}/slam_${id}_contact.png"
    fi
    render_one "$id" "$p"
  done
elif [[ "$EFFECT" == "wave2" ]]; then
  for id in default bubble_heart fire parlor_bell emp_pulse crystal_xmas; do
    p=""
    if [[ -n "$PREVIEW_PATH" ]]; then
      p="${PREVIEW_PATH%/}/slam_${id}_contact.png"
    fi
    render_one "$id" "$p"
  done
else
  render_one "$EFFECT" "$PREVIEW_PATH"
fi
