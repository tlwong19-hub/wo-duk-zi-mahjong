#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_DIR="$ROOT_DIR/godot-vfx/win-studio"

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <effect_id|wave1|wave2> [--preview <contact_dir_or_png>]" >&2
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
  local out_atlas="$ROOT_DIR/web/src/assets/vfx/win_${id}_sheet.webp"
  local tmp_frames
  tmp_frames="$(mktemp -d "${TMPDIR:-/tmp}/win_${id}.XXXXXX")"

  echo "=== [win:$id] Using Godot $("$BIN" --version) ==="
  LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a -s "-screen 0 640x480x24" \
    "$BIN" --audio-driver Dummy --rendering-driver opengl3 --quit-after 420 \
    --path "$PROJECT_DIR" \
    "res://scenes/${id}.tscn" \
    -- --out "$tmp_frames"

  mkdir -p "$(dirname "$out_atlas")"

  python3 - "$tmp_frames" "$out_atlas" "$preview" "$id" <<'PY'
import os, sys
from PIL import Image, ImageDraw

frames_dir, out_atlas, preview_path, effect_id = sys.argv[1:5]
COLS, ROWS, TOTAL = 8, 6, 48
FRAME_W, FRAME_H = 448, 336

frames = []
for i in range(TOTAL):
    p = os.path.join(frames_dir, f"frame_{i:03d}.png")
    if not os.path.exists(p):
        raise SystemExit(f"FAIL [win:{effect_id}]: missing rendered frame {p}")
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

c_mn, c_mx, c_nz, c_corners = alpha_stats(frames[7])
l_mn, l_mx, l_nz, l_corners = alpha_stats(frames[47])
print(f"[win:{effect_id}] Frame 07 alpha: min={c_mn} max={c_mx} opaque_px={c_nz} corners={c_corners}")
print(f"[win:{effect_id}] Frame 47 alpha: min={l_mn} max={l_mx} opaque_px={l_nz} corners={l_corners}")

if any(c != 0 for c in c_corners):
    raise SystemExit(f"FAIL [win:{effect_id}]: climax frame corners not transparent: {c_corners}")
if c_nz < 6000:
    raise SystemExit(f"FAIL [win:{effect_id}]: climax frame too empty (opaque_px={c_nz})")
if l_nz != 0:
    raise SystemExit(f"FAIL [win:{effect_id}]: frame 47 not completely transparent (opaque_px={l_nz})")

atlas = Image.new("RGBA", (COLS * FRAME_W, ROWS * FRAME_H), (0, 0, 0, 0))
for i, img in enumerate(frames):
    r, c = divmod(i, COLS)
    atlas.paste(img, (c * FRAME_W, r * FRAME_H))

quality = 80
size_kb = 9999.0
for q in (80, 74, 68, 62):
    quality = q
    atlas.save(out_atlas, "WEBP", quality=q, method=6)
    size_kb = os.path.getsize(out_atlas) / 1024.0
    if size_kb <= 460.0:
        break

print(f"[win:{effect_id}] Saved atlas: {out_atlas} ({atlas.size[0]}x{atlas.size[1]}, q={quality}, {size_kb:.1f} KB)")

if preview_path:
    os.makedirs(os.path.dirname(preview_path), exist_ok=True)
    picks = [2, 7, 14, 24, 34, 42]
    sheet = Image.new("RGBA", (3 * FRAME_W, 2 * FRAME_H), (11, 22, 44, 255))
    draw = ImageDraw.Draw(sheet)
    for k, fi in enumerate(picks):
        rr, cc = divmod(k, 3)
        ox, oy = cc * FRAME_W, rr * FRAME_H
        tile_bg = Image.new("RGBA", (FRAME_W, FRAME_H), (11, 22, 44, 255))
        tile_bg.alpha_composite(frames[fi])
        sheet.paste(tile_bg, (ox, oy))
        draw.rectangle([ox, oy, ox + FRAME_W - 1, oy + FRAME_H - 1], outline=(230, 198, 124, 190), width=2)
        draw.text((ox + 10, oy + 8), f"win:{effect_id} f{fi:02d} ({fi * 50}ms)", fill=(255, 241, 196, 255))
    sheet.convert("RGB").save(preview_path, "PNG")
    print(f"[win:{effect_id}] Saved contact sheet: {preview_path}")
PY

  rm -rf "$tmp_frames"
}

if [[ "$EFFECT" == "wave1" ]]; then
  for id in lucky_cat crystal_xmas ink_taiji casino_jackpot neon_hk cyber_overload cosmic_burst; do
    p=""
    if [[ -n "$PREVIEW_PATH" ]]; then
      p="${PREVIEW_PATH%/}/win_${id}_contact.png"
    fi
    render_one "$id" "$p"
  done
elif [[ "$EFFECT" == "wave2" ]]; then
  for id in sakura_magic shadow_monarch nuke_table dragon_ascend golden_rain bubble_pop default; do
    p=""
    if [[ -n "$PREVIEW_PATH" ]]; then
      p="${PREVIEW_PATH%/}/win_${id}_contact.png"
    fi
    render_one "$id" "$p"
  done
else
  render_one "$EFFECT" "$PREVIEW_PATH"
fi
