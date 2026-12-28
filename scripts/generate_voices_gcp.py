#!/usr/bin/env python3
"""
Generate all 64 Hong Kong Cantonese (yue-HK) voice clips using Google Cloud
Text-to-Speech Chirp3-HD studio voices and normalize them to compact MP3s via ffmpeg.

Usage:
  python3 scripts/generate_voices_gcp.py --force
  python3 scripts/generate_voices_gcp.py --only vp_xmas_1,vp_xmas_2,boss_ll_c1 --force
"""

import argparse
import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

PROJECT_ID = os.environ.get("GCP_PROJECT_ID", "level-runway-s4flp")
TTS_URL = "https://texttospeech.googleapis.com/v1/text:synthesize"
DEFAULT_OUT = Path("web/public/voices")

# Each entry: (clip_id, text, chirp3_hd_voice_name, speaking_rate)
CLIPS = [
    # Quick Chat (qc_1 .. qc_9)
    ("qc_1", "一二一二，隻腳啦！", "yue-HK-Chirp3-HD-Puck", 1.10),
    ("qc_2", "慢吞吞，食雲吞！", "yue-HK-Chirp3-HD-Puck", 1.06),
    ("qc_3", "大蝦細，俾屎餵呀！", "yue-HK-Chirp3-HD-Algenib", 1.08),
    ("qc_4", "嗱，小心呀！", "yue-HK-Chirp3-HD-Zephyr", 1.06),
    ("qc_5", "哇！乜你噉都打得出呀？", "yue-HK-Chirp3-HD-Puck", 1.10),
    ("qc_6", "真係太唔小心啦！", "yue-HK-Chirp3-HD-Charon", 1.04),
    ("qc_7", "師兄睇路呀！", "yue-HK-Chirp3-HD-Orus", 1.06),
    ("qc_8", "若要人不知，唔好咁低B！", "yue-HK-Chirp3-HD-Puck", 1.08),
    ("qc_9", "奶奶，呢啲唔係叫鬆呀，叫誅呀！", "yue-HK-Chirp3-HD-Fenrir", 1.08),

    # Voice Pack: HK Classic (vp_hk_1 .. vp_hk_3)
    ("vp_hk_1", "我一秒鐘幾十萬上落！", "yue-HK-Chirp3-HD-Orus", 1.08),
    ("vp_hk_2", "唔好同我講耶穌！", "yue-HK-Chirp3-HD-Algenib", 1.08),
    ("vp_hk_3", "做人冇公關，食得屎！", "yue-HK-Chirp3-HD-Orus", 1.05),

    # Voice Pack: Rich (vp_rich_1 .. vp_rich_3)
    ("vp_rich_1", "錢唔係問題，問題係你冇錢！", "yue-HK-Chirp3-HD-Charon", 1.04),
    ("vp_rich_2", "今晚全場我請，但你哋找數！", "yue-HK-Chirp3-HD-Algieba", 1.06),
    ("vp_rich_3", "贏到數錢數到手軟！", "yue-HK-Chirp3-HD-Achird", 1.08),

    # Voice Pack: Sweet Princess (vp_sweet_1 .. vp_sweet_3)
    ("vp_sweet_1", "人哋唔小心又食糊啦，唔好嬲豬呀！", "yue-HK-Chirp3-HD-Leda", 1.05),
    ("vp_sweet_2", "打咁慢嘅，人哋敷完面膜都未到我！", "yue-HK-Chirp3-HD-Leda", 1.06),
    ("vp_sweet_3", "呢隻牌好靚呀，唔捨得打俾你呀嘛！", "yue-HK-Chirp3-HD-Leda", 1.04),

    # Voice Pack: Shadow Monarch (vp_shadow_1 .. vp_shadow_3)
    ("vp_shadow_1", "凡人，跪低迎接天雷吧！", "yue-HK-Chirp3-HD-Fenrir", 0.96),
    ("vp_shadow_2", "呢張牌，已經寫咗你個名。", "yue-HK-Chirp3-HD-Fenrir", 0.94),
    ("vp_shadow_3", "全場，已經入咗我嘅領域。", "yue-HK-Chirp3-HD-Enceladus", 0.95),

    # Voice Pack: HK Parlor (vp_parlor_1 .. vp_parlor_3)
    ("vp_parlor_1", "喂！行快兩步啦，雀館就打烊喇！", "yue-HK-Chirp3-HD-Gacrux", 1.12),
    ("vp_parlor_2", "咪再摸啦，隻牌畀你摸到甩色呀！", "yue-HK-Chirp3-HD-Gacrux", 1.10),
    ("vp_parlor_3", "三姑六婆都知你做緊清一色啦！", "yue-HK-Chirp3-HD-Callirrhoe", 1.08),

    # Voice Pack: Cha Chaan Teng (vp_cct_1 .. vp_cct_3)
    ("vp_cct_1", "靚仔，凍檸茶少甜走冰，順便出銃啦！", "yue-HK-Chirp3-HD-Puck", 1.10),
    ("vp_cct_2", "菠蘿油新鮮出爐，你副牌就凍過水！", "yue-HK-Chirp3-HD-Puck", 1.08),
    ("vp_cct_3", "伙記！呢位師兄叫糊叫到茶都涼晒！", "yue-HK-Chirp3-HD-Achird", 1.10),

    # Voice Pack: Crystal Christmas Sweet Girl (vp_xmas_1 .. vp_xmas_prev)
    ("vp_xmas_1", "聖誕快樂！", "yue-HK-Chirp3-HD-Aoede", 1.04),
    ("vp_xmas_2", "食食食，請你食火雞脾㗎！", "yue-HK-Chirp3-HD-Aoede", 1.06),
    ("vp_xmas_3", "聖誕老人呀！", "yue-HK-Chirp3-HD-Aoede", 1.06),
    ("vp_xmas_prev", "聖誕快樂！食食食，請你食火雞脾㗎！", "yue-HK-Chirp3-HD-Aoede", 1.06),

    # Shadow Monarch / Special (sm_*)
    ("sm_win", "唔好意思，又賺一筆！", "yue-HK-Chirp3-HD-Orus", 1.04),
    ("sm_reply", "叻啦叻啦，微臣董超先行告退！", "yue-HK-Chirp3-HD-Puck", 1.06),
    ("sm_preview", "唔好意思，又賺一筆！叻啦叻啦，微臣董超先行告退！", "yue-HK-Chirp3-HD-Orus", 1.05),

    # Boss: Landlady (boss_ll_*)
    ("boss_ll_prev", "唔交租仲喺度打麻雀？快啲打牌啦！", "yue-HK-Chirp3-HD-Kore", 1.12),
    ("boss_ll_c1", "收聲啦！唔交租仲喺度講廢話，快啲打牌呀！", "yue-HK-Chirp3-HD-Kore", 1.14),
    ("boss_ll_c2", "你再嘈我加你三成租㗎！快手啲！", "yue-HK-Chirp3-HD-Kore", 1.14),
    ("boss_ll_c3", "邊個喺度大呼小叫？想食我一記獅吼功呀！", "yue-HK-Chirp3-HD-Kore", 1.12),
    ("boss_ll_s1", "好大膽！敢拍爛我張麻雀枱？即刻賠錢呀！", "yue-HK-Chirp3-HD-Kore", 1.15),
    ("boss_ll_s2", "你拍多下試下！連按金都扣埋你呀！", "yue-HK-Chirp3-HD-Kore", 1.14),
    ("boss_ll_w1", "哈哈哈！今個月啲租有着落啦，多謝晒！", "yue-HK-Chirp3-HD-Kore", 1.10),
    ("boss_ll_w2", "食糊！快啲找數，唔好諗住走數呀！", "yue-HK-Chirp3-HD-Kore", 1.12),

    # Boss: Assassin (boss_as_*)
    ("boss_as_c1", "你嘅破綻，我已經睇穿晒。", "yue-HK-Chirp3-HD-Fenrir", 0.96),
    ("boss_as_c2", "講太多嘢，只會暴露你嘅手牌。", "yue-HK-Chirp3-HD-Fenrir", 0.95),
    ("boss_as_c3", "靜啲。你下一隻打乜，我已經知道。", "yue-HK-Chirp3-HD-Fenrir", 0.95),
    ("boss_as_s1", "無謂嘅掙扎，你已經輸咗。", "yue-HK-Chirp3-HD-Fenrir", 0.96),
    ("boss_as_s2", "憤怒，只會令你更快出銃。", "yue-HK-Chirp3-HD-Fenrir", 0.95),
    ("boss_as_w1", "一擊必殺。多謝承讓。", "yue-HK-Chirp3-HD-Fenrir", 0.96),
    ("boss_as_w2", "任務完成，收走你嘅鑽石。", "yue-HK-Chirp3-HD-Fenrir", 0.96),

    # Boss: God of Gamblers (boss_gd_*)
    ("boss_gd_c1", "俾塊朱古力我，呢舖我已經睇透晒你副牌。", "yue-HK-Chirp3-HD-Charon", 0.98),
    ("boss_gd_c2", "後生仔，你摸隻牌個微表情，已經出賣咗你。", "yue-HK-Chirp3-HD-Charon", 0.97),
    ("boss_gd_c3", "喺賭神面前演戲，你仲未夠班。", "yue-HK-Chirp3-HD-Charon", 0.98),
    ("boss_gd_s1", "冷靜啲，真正嘅高手係唔會拍枱㗎。", "yue-HK-Chirp3-HD-Charon", 0.97),
    ("boss_gd_s2", "你拍枱嗰陣隻手震咗一下，你叫緊單吊呀？", "yue-HK-Chirp3-HD-Charon", 0.99),
    ("boss_gd_w1", "唔好意思，呢舖係我計好晒嘅。", "yue-HK-Chirp3-HD-Charon", 0.98),
    ("boss_gd_w2", "承讓晒，記得買多排朱古力請我食。", "yue-HK-Chirp3-HD-Charon", 1.00),

    # AI Replies (ai_rep_1 .. ai_rep_8)
    ("ai_rep_1", "哇，睇港產片睇上腦呀？陣間贏埋你條底褲呀！", "yue-HK-Chirp3-HD-Puck", 1.08),
    ("ai_rep_2", "咁豪爽呀？好呀，陣間我食爆棚你找數呀！", "yue-HK-Chirp3-HD-Despina", 1.08),
    ("ai_rep_3", "唔好嬲豬，你再咁唔小心我拍爛張枱㗎！", "yue-HK-Chirp3-HD-Zephyr", 1.06),
    ("ai_rep_4", "收皮啦中二病，陣間一隻絕章卡死你呀！", "yue-HK-Chirp3-HD-Algenib", 1.10),
    ("ai_rep_5", "打烊？我仲要贏多十鋪先返屋企呀！", "yue-HK-Chirp3-HD-Achird", 1.08),
    ("ai_rep_6", "伙記，幫呢位師兄加底出銃套餐唔該！", "yue-HK-Chirp3-HD-Puck", 1.08),
    ("ai_rep_7", "飲啖凍檸茶降下火先啦，陣間輸到面青呀！", "yue-HK-Chirp3-HD-Zephyr", 1.06),
    ("ai_rep_8", "菠蘿油我就照食，不過呢局個糊都係我食！", "yue-HK-Chirp3-HD-Despina", 1.08),
]


def get_access_token() -> str:
    env_tok = os.environ.get("GCP_ACCESS_TOKEN", "").strip()
    if env_tok:
        return env_tok
    out = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    return out


def synthesize_one(clip, token: str, out_dir: Path, force: bool) -> tuple[str, str, int]:
    clip_id, text, voice_name, rate = clip
    out_path = out_dir / f"{clip_id}.mp3"
    if out_path.exists() and not force and out_path.stat().st_size > 2000:
        return (clip_id, "skipped", out_path.stat().st_size)

    payload = json.dumps({
        "input": {"text": text},
        "voice": {"languageCode": "yue-HK", "name": voice_name},
        "audioConfig": {
            "audioEncoding": "MP3",
            "speakingRate": rate,
        },
    }).encode("utf-8")

    audio_bytes = None
    last_err = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(
                TTS_URL,
                data=payload,
                method="POST",
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Goog-User-Project": PROJECT_ID,
                    "Content-Type": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                audio_bytes = base64.b64decode(body["audioContent"])
                break
        except urllib.error.HTTPError as e:
            last_err = f"HTTP {e.code}: {e.read().decode('utf-8', errors='ignore')[:200]}"
            if e.code in (429, 500, 503):
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(last_err) from e
        except Exception as e:
            last_err = str(e)
            time.sleep(1.5 * (attempt + 1))

    if not audio_bytes:
        raise RuntimeError(f"Failed {clip_id}: {last_err}")

    tmp_in = out_dir / f".{clip_id}.raw.mp3"
    tmp_out = out_dir / f".{clip_id}.norm.mp3"
    tmp_in.write_bytes(audio_bytes)
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(tmp_in),
                "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
                "-codec:a", "libmp3lame", "-b:a", "64k", "-ac", "1", "-ar", "24000",
                str(tmp_out),
            ],
            check=True,
        )
        tmp_out.replace(out_path)
    finally:
        tmp_in.unlink(missing_ok=True)
        tmp_out.unlink(missing_ok=True)

    return (clip_id, "ok", out_path.stat().st_size)


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate 64 HK Cantonese voice MP3s via Google Cloud Chirp3-HD TTS")
    parser.add_argument("--force", action="store_true", help="Overwrite existing MP3 files")
    parser.add_argument("--only", type=str, default="", help="Comma-separated clip IDs to regenerate")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="Output directory")
    parser.add_argument("--workers", type=int, default=4, help="Parallel synthesis workers")
    args = parser.parse_args()

    only_set = {x.strip() for x in args.only.split(",") if x.strip()} if args.only else None
    targets = [c for c in CLIPS if only_set is None or c[0] in only_set]
    if not targets:
        print("No matching clip IDs found.", file=sys.stderr)
        return 1

    args.out.mkdir(parents=True, exist_ok=True)
    token = get_access_token()
    print(f"Synthesizing {len(targets)} clips into {args.out} using Google Cloud Chirp3-HD (yue-HK)...")

    ok = 0
    skipped = 0
    failed = []
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = {pool.submit(synthesize_one, c, token, args.out, args.force): c[0] for c in targets}
        for fut in as_completed(futs):
            cid = futs[fut]
            try:
                _, status, size = fut.result()
                if status == "skipped":
                    skipped += 1
                else:
                    ok += 1
                print(f"  [{status}] {cid}.mp3 ({size} bytes)")
            except Exception as e:
                failed.append((cid, str(e)))
                print(f"  [FAIL] {cid}: {e}", file=sys.stderr)

    print(f"Done: ok={ok}, skipped={skipped}, failed={len(failed)}, total_catalog={len(CLIPS)}")
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
