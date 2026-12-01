#!/usr/bin/env python3
"""
VidGen 3D — Automated Post-Render Visual & Loudness QA Auditor.

Dependencies: Python 3.12 stdlib + numpy + PIL (Pillow) + system ffmpeg/ffprobe ONLY.
Zero OpenCV (cv2).

Verifies 9:16 resolution, 30 fps, codec/duration, EBU R128 loudness (LUFS/LRA/TP),
black/white/frozen frames, luma p5/p95 tonal range, lower-third caption safe-zone
placement (y=68-75% vs Reels UI clutter y>78%), and generates:
  - qa_report.json
  - contact_sheet_1fps.png
  - key_beats_grid.png
Exits non-zero (1) on any hard failure.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

np: Any = None
Image: Any = None
ImageDraw: Any = None


def _ensure_deps() -> None:
    global np, Image, ImageDraw
    if np is None:
        import numpy as _np
        from PIL import Image as _Image, ImageDraw as _ImageDraw
        np = _np
        Image = _Image
        ImageDraw = _ImageDraw


def run_cmd(cmd: list[str], binary: bool = False) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=not binary)


def parse_fps(rate_str: str) -> float:
    if "/" in rate_str:
        num, den = rate_str.split("/", 1)
        d = float(den)
        return float(num) / d if d != 0 else 0.0
    return float(rate_str or 0.0)


def probe_video(video_path: str) -> dict[str, Any]:
    res = run_cmd([
        "ffprobe", "-v", "error",
        "-show_entries",
        "stream=index,codec_type,codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,sample_rate,channels,bit_rate"
        ":format=duration,size,bit_rate",
        "-of", "json", video_path,
    ])
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed on {video_path}: {res.stderr}")
    data = json.loads(res.stdout)
    v_streams = [s for s in data.get("streams", []) if s.get("codec_type") == "video"]
    a_streams = [s for s in data.get("streams", []) if s.get("codec_type") == "audio"]
    if not v_streams:
        raise RuntimeError(f"No video stream found in {video_path}")
    v = v_streams[0]
    fmt = data.get("format", {})
    w = int(v.get("width", 0))
    h = int(v.get("height", 0))
    fps = parse_fps(v.get("r_frame_rate") or v.get("avg_frame_rate") or "0")
    duration = float(fmt.get("duration") or 0.0)
    nb_frames = int(v["nb_frames"]) if v.get("nb_frames") and str(v["nb_frames"]).isdigit() else int(round(duration * fps))
    return {
        "width": w,
        "height": h,
        "aspect_ratio": round(w / h, 5) if h > 0 else 0.0,
        "fps": round(fps, 3),
        "duration_s": round(duration, 3),
        "nb_frames": nb_frames,
        "video_codec": v.get("codec_name"),
        "pix_fmt": v.get("pix_fmt"),
        "size_bytes": int(fmt.get("size") or 0),
        "audio_streams": [
            {
                "codec": a.get("codec_name"),
                "sample_rate": int(a.get("sample_rate") or 0),
                "channels": int(a.get("channels") or 0),
                "bit_rate": int(a.get("bit_rate") or 0) if a.get("bit_rate") else None,
            }
            for a in a_streams
        ],
    }


def measure_audio_loudness(video_path: str) -> dict[str, Any]:
    e_res = run_cmd([
        "ffmpeg", "-hide_banner", "-i", video_path,
        "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-",
    ])
    stderr = e_res.stderr
    idx = stderr.rfind("Summary:")
    tail = stderr[idx:] if idx >= 0 else stderr

    def grab(pattern: str) -> float | None:
        m = re.search(pattern, tail)
        return float(m.group(1)) if m else None

    i_lufs = grab(r"I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS")
    lra = grab(r"LRA:\s*([-+]?\d+(?:\.\d+)?)\s*LU")
    tp = grab(r"Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS")

    s_res = run_cmd([
        "ffmpeg", "-hide_banner", "-i", video_path,
        "-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-",
    ])
    silences = []
    for line in s_res.stderr.splitlines():
        if "silence_end:" in line:
            m = re.search(r"silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)", line)
            if m:
                end_s = float(m.group(1))
                dur_s = float(m.group(2))
                silences.append({"start": round(end_s - dur_s, 3), "end": round(end_s, 3), "duration": round(dur_s, 3)})

    return {
        "integrated_lufs": i_lufs,
        "lra_lu": lra,
        "true_peak_dbfs": tp,
        "silences_gt_0_3s": silences,
    }


def decode_frames_rgb(video_path: str, w: int = 180, h: int = 320) -> np.ndarray:
    res = run_cmd([
        "ffmpeg", "-v", "error", "-i", video_path,
        "-vf", f"scale={w}:{h}:flags=area",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ], binary=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg frame decode failed: {res.stderr.decode('utf-8', 'replace')}")
    frame_bytes = w * h * 3
    n = len(res.stdout) // frame_bytes
    if n == 0:
        raise RuntimeError("Decoded 0 video frames.")
    return np.frombuffer(res.stdout[:n * frame_bytes], dtype=np.uint8).reshape(n, h, w, 3)


def extract_fullres_frame(video_path: str, timestamp_s: float) -> Image.Image | None:
    res = run_cmd([
        "ffmpeg", "-v", "error", "-ss", f"{max(0.0, timestamp_s):.3f}",
        "-i", video_path, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-",
    ], binary=True)
    if res.returncode != 0 or not res.stdout:
        return None
    from io import BytesIO
    return Image.open(BytesIO(res.stdout)).convert("RGB")


def analyze_lower_third_safe_zone(luma: np.ndarray) -> dict[str, Any]:
    """
    Detect crisp high-contrast caption-like pixels (bright fill > 0.90 adjacent to
    dark stroke < 0.14) inside the target caption band (y=68%-75%) vs the Reels/Shorts
    bottom UI clutter zone (y>78%, specifically y=78%-96%).
    """
    n, h, w = luma.shape
    bright = luma > 0.90
    dark = luma < 0.14
    # 3x3 morphological dilation of dark pixels using numpy slicing (zero cv2)
    dark_pad = np.pad(dark, ((0, 0), (1, 1), (1, 1)), mode="constant", constant_values=False)
    near_dark = (
        dark_pad[:, 0:h, 0:w] | dark_pad[:, 0:h, 1:w + 1] | dark_pad[:, 0:h, 2:w + 2]
        | dark_pad[:, 1:h + 1, 0:w] | dark_pad[:, 1:h + 1, 2:w + 2]
        | dark_pad[:, 2:h + 2, 0:w] | dark_pad[:, 2:h + 2, 1:w + 1] | dark_pad[:, 2:h + 2, 2:w + 2]
    )
    text_like = bright & near_dark

    # Restrict horizontally to center 70% where captions live
    x0, x1 = int(w * 0.15), int(w * 0.85)
    safe_y0, safe_y1 = int(h * 0.68), int(h * 0.75)
    clutter_y0, clutter_y1 = int(h * 0.78), int(h * 0.96)

    safe_density = text_like[:, safe_y0:safe_y1, x0:x1].mean(axis=(1, 2))
    clutter_density = text_like[:, clutter_y0:clutter_y1, x0:x1].mean(axis=(1, 2))

    # Frames showing notable high-contrast white-on-black text intrusion below y=78%
    intrusion_frames = [int(i) for i in range(n) if clutter_density[i] > 0.008 and clutter_density[i] > safe_density[i] * 0.8]
    return {
        "caption_band_y_pct": [68, 75],
        "reels_ui_clutter_y_pct": [78, 96],
        "mean_text_like_density_safe_band": round(float(safe_density.mean()), 5),
        "max_text_like_density_safe_band": round(float(safe_density.max()), 5),
        "mean_text_like_density_clutter_zone": round(float(clutter_density.mean()), 5),
        "max_text_like_density_clutter_zone": round(float(clutter_density.max()), 5),
        "clutter_intrusion_frame_count": len(intrusion_frames),
        "clutter_intrusion_sample_frames": intrusion_frames[:20],
    }


def draw_badge(draw: ImageDraw.ImageDraw, x: int, y: int, text: str, bg: str = "#11161F", fg: str = "#FFE066") -> None:
    bbox = draw.textbbox((x + 4, y + 2), text)
    draw.rectangle([x, y, bbox[2] + 5, bbox[3] + 3], fill=bg)
    draw.text((x + 4, y + 2), text, fill=fg)


def build_contact_sheet_1fps(frames: np.ndarray, fps: float, out_path: str) -> int:
    n = len(frames)
    step = max(1, int(round(fps))) if fps > 0 else 30
    indices = list(range(0, n, step))
    if not indices:
        indices = [0]
    cols = min(10, len(indices))
    rows = int(math.ceil(len(indices) / cols))
    tw, th = 144, 256
    sheet = Image.new("RGB", (cols * tw, rows * th), (12, 14, 18))
    draw = ImageDraw.Draw(sheet)

    for idx, fnum in enumerate(indices):
        r, c = divmod(idx, cols)
        x, y = c * tw, r * th
        thumb = Image.fromarray(frames[fnum]).resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x, y))
        sec = fnum / max(fps, 1.0)
        draw_badge(draw, x + 3, y + 3, f"t={sec:04.1f}s f{fnum}")

    sheet.save(out_path)
    return len(indices)


def build_key_beats_grid(
    video_path: str,
    duration_s: float,
    fps: float,
    luma_p5: np.ndarray,
    luma_p95: np.ndarray,
    shots: list[dict[str, Any]],
    explicit_beats: list[float] | None,
    out_path: str,
) -> list[dict[str, Any]]:
    n_frames = len(luma_p5)
    beats: list[tuple[float, str]] = []
    if explicit_beats:
        for idx, t in enumerate(explicit_beats[:6]):
            beats.append((min(max(0.0, t), max(0.0, duration_s - 0.05)), f"beat {idx + 1}"))
    elif shots:
        # Pick up to 6 evenly distributed shot midpoints
        picks = np.linspace(0, len(shots) - 1, min(6, len(shots))).round().astype(int)
        for p in picks:
            s = shots[int(p)]
            mid_f = (int(s["a"]) + int(s["b"])) // 2
            t = mid_f / max(fps, 1.0)
            label = s.get("name") or f"shot {s.get('id', p + 1)}"
            beats.append((t, str(label)))
    else:
        fracs = [0.05, 0.22, 0.40, 0.58, 0.76, 0.92]
        labels = ["hook", "setup", "build", "turn", "climax", "payoff"]
        for frac, lbl in zip(fracs, labels):
            beats.append((max(0.0, min(duration_s - 0.05, duration_s * frac)), lbl))

    cols = min(3, len(beats))
    rows = int(math.ceil(len(beats) / cols))
    tw, th = 360, 640
    header_h = 26
    pad = 8
    grid = Image.new(
        "RGB",
        (cols * tw + (cols + 1) * pad, rows * (th + header_h) + (rows + 1) * pad),
        (16, 18, 24),
    )
    draw = ImageDraw.Draw(grid)
    selected_meta: list[dict[str, Any]] = []

    for idx, (t, label) in enumerate(beats):
        r, c = divmod(idx, cols)
        x = pad + c * (tw + pad)
        y = pad + r * (th + header_h + pad)
        fnum = min(n_frames - 1, max(0, int(round(t * max(fps, 1.0)))))
        p5_v = float(luma_p5[fnum])
        p95_v = float(luma_p95[fnum])
        img = extract_fullres_frame(video_path, t)
        if img is not None:
            img = img.resize((tw, th), Image.Resampling.LANCZOS)
            grid.paste(img, (x, y + header_h))
        # Draw header + safe-zone guide ticks (68%, 75%, 78%) on side margins
        draw.rectangle([x, y, x + tw, y + header_h], fill=(26, 34, 47))
        draw.text((x + 6, y + 6), f"{label} | t={t:.2f}s (f{fnum}) | p5={p5_v:.2f} p95={p95_v:.2f}", fill=(245, 248, 255))
        for pct, color in ((0.68, "#4CD964"), (0.75, "#4CD964"), (0.78, "#FD5B51")):
            gy = y + header_h + int(th * pct)
            draw.line([(x, gy), (x + 14, gy)], fill=color, width=2)
            draw.line([(x + tw - 14, gy), (x + tw, gy)], fill=color, width=2)
        selected_meta.append({"label": label, "time_s": round(t, 3), "frame": fnum, "p5": round(p5_v, 3), "p95": round(p95_v, 3)})

    grid.save(out_path)
    return selected_meta


def load_shots_meta(shots_path: str | None) -> tuple[list[dict[str, Any]], set[int]]:
    if not shots_path:
        return [], set()
    with open(shots_path, "r", encoding="utf-8-sig") as fh:
        meta = json.load(fh)
    shots = meta.get("shots", [])
    planned: set[int] = set()

    def add_spans(raw: Any) -> None:
        if not raw:
            return
        if isinstance(raw, list) and len(raw) == 2 and all(isinstance(v, (int, float)) for v in raw):
            planned.update(range(int(raw[0]) - 1, int(raw[1]) + 2))
        elif isinstance(raw, list):
            for item in raw:
                if isinstance(item, list) and len(item) == 2:
                    planned.update(range(int(item[0]) - 1, int(item[1]) + 2))

    add_spans(meta.get("flash"))
    add_spans(meta.get("xfade"))
    add_spans(meta.get("planned"))
    for s in shots:
        a = int(s["a"])
        planned.update((a - 1, a))
    return shots, planned


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="VidGen 3D automated post-render visual & loudness QA auditor.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    p.add_argument("--video", required=True, help="Path to rendered MP4 video to audit")
    p.add_argument("--out-dir", required=True, help="Directory to write qa_report.json, contact_sheet_1fps.png, key_beats_grid.png")
    p.add_argument("--shots", default=None, help="Optional shots.json defining shot boundaries and planned flashes/crossfades")
    p.add_argument("--expect-silent", action="store_true", help="Expect a silent preview video (skip LUFS check; warn/fail if unexpected audio)")
    p.add_argument("--target-lufs", type=float, default=-14.0, help="Target integrated loudness in LUFS (-14.0 broadcast or -11.0 mobile-hot)")
    p.add_argument("--lufs-tol", type=float, default=1.5, help="Allowed +/- LU tolerance around --target-lufs")
    p.add_argument("--max-tp", type=float, default=-0.2, help="Maximum allowed True Peak in dBFS")
    p.add_argument("--key-beats", default=None, help="Optional comma-separated timestamps in seconds for key_beats_grid.png")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_arg_parser().parse_args(argv)
    _ensure_deps()
    video_path = os.path.abspath(args.video)
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if not os.path.exists(video_path):
        print(f"[qa_audit] Hard failure: video not found: {video_path}", file=sys.stderr)
        return 1

    hard_failures: list[str] = []
    warnings: list[str] = []

    specs = probe_video(video_path)
    w, h = specs["width"], specs["height"]
    fps = specs["fps"]
    expected_ar = 9.0 / 16.0
    if h == 0 or abs(specs["aspect_ratio"] - expected_ar) > 0.01:
        hard_failures.append(f"Invalid aspect ratio {w}x{h} ({specs['aspect_ratio']}); expected 9:16 ({expected_ar:.4f}).")
    if w < 720 or h < 1280:
        warnings.append(f"Resolution {w}x{h} is below 720x1280 reference minimum.")
    if abs(fps - 30.0) > 0.15:
        hard_failures.append(f"Unexpected FPS {fps}; expected 30.0 fps.")
    if specs["pix_fmt"] and specs["pix_fmt"] != "yuv420p":
        warnings.append(f"Pixel format is {specs['pix_fmt']}; prefer yuv420p for mobile playback compatibility.")

    # Audio & loudness audit
    has_audio = len(specs["audio_streams"]) > 0
    audio_report: dict[str, Any] = {"present": has_audio}
    if args.expect_silent:
        if has_audio:
            warnings.append("Audio stream present even though --expect-silent was specified.")
    else:
        if not has_audio:
            hard_failures.append("Missing audio stream (pass --expect-silent for silent preview renders).")
        else:
            loud = measure_audio_loudness(video_path)
            audio_report.update(loud)
            i_lufs = loud.get("integrated_lufs")
            tp = loud.get("true_peak_dbfs")
            if i_lufs is None:
                hard_failures.append("Could not measure EBU R128 integrated loudness.")
            else:
                delta = abs(i_lufs - args.target_lufs)
                if delta > args.lufs_tol:
                    hard_failures.append(
                        f"Integrated loudness {i_lufs:.1f} LUFS outside target {args.target_lufs:.1f} +/- {args.lufs_tol:.1f} LU."
                    )
                elif delta > 0.8:
                    warnings.append(f"Integrated loudness {i_lufs:.1f} LUFS drifts > 0.8 LU from target {args.target_lufs:.1f}.")
            if tp is not None:
                if tp > args.max_tp:
                    hard_failures.append(f"True peak {tp:.2f} dBFS exceeds ceiling {args.max_tp:.2f} dBFS.")
                elif tp > -0.8:
                    warnings.append(f"True peak {tp:.2f} dBFS is close to clipping ceiling (-1.0 dBFS recommended).")

    # Frame decode & visual metrics
    shots, planned = load_shots_meta(args.shots)
    frames = decode_frames_rgb(video_path, 180, 320)
    n = len(frames)
    f32 = frames.astype(np.float32) / 255.0
    luma = f32 @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    mx = f32.max(axis=-1)
    mn = f32.min(axis=-1)
    sat = np.where(mx > 0.06, (mx - mn) / np.maximum(mx, 1e-6), 0.0)

    luma_flat = luma.reshape(n, -1)
    mean_luma = luma_flat.mean(axis=1)
    p5_luma = np.percentile(luma_flat, 5, axis=1)
    p50_luma = np.percentile(luma_flat, 50, axis=1)
    p95_luma = np.percentile(luma_flat, 95, axis=1)
    sat_flat = sat.reshape(n, -1)
    p50_sat = np.percentile(sat_flat, 50, axis=1)
    p90_sat = np.percentile(sat_flat, 90, axis=1)

    diff = np.abs(np.diff(frames.astype(np.int16), axis=0)).mean(axis=(1, 2, 3)) if n > 1 else np.zeros(0, dtype=np.float32)
    med = np.array([np.median(diff[max(0, i - 8):i + 9]) for i in range(len(diff))], dtype=np.float32) if len(diff) else np.zeros(0)

    unplanned_black = [int(i) for i in range(n) if mean_luma[i] < 0.04 and i not in planned]
    unplanned_white = [int(i) for i in range(n) if mean_luma[i] > 0.93 and i not in planned]
    unplanned_pops = [int(i + 1) for i in range(len(diff)) if diff[i] > 3.0 * med[i] + 1.0 and (i + 1) not in planned]

    frozen_runs: list[list[int]] = []
    warn_frozen: list[list[int]] = []
    run_start: int | None = None
    for i in range(len(diff)):
        if diff[i] < 0.02:
            if run_start is None:
                run_start = i
        else:
            if run_start is not None:
                length = i - run_start
                if length >= 12:
                    frozen_runs.append([run_start, i])
                elif length >= 8:
                    warn_frozen.append([run_start, i])
                run_start = None
    if run_start is not None:
        length = len(diff) - run_start
        if length >= 12:
            frozen_runs.append([run_start, len(diff)])
        elif length >= 8:
            warn_frozen.append([run_start, len(diff)])

    if unplanned_black:
        hard_failures.append(f"Detected {len(unplanned_black)} unintended black frame(s): {unplanned_black[:10]}")
    if unplanned_white:
        hard_failures.append(f"Detected {len(unplanned_white)} unintended white frame(s): {unplanned_white[:10]}")
    if frozen_runs:
        hard_failures.append(f"Detected {len(frozen_runs)} frozen span(s) >= 12 frames: {frozen_runs[:10]}")
    if warn_frozen:
        warnings.append(f"Detected {len(warn_frozen)} near-static span(s) of 8-11 frames: {warn_frozen[:10]}")

    med_p5 = float(np.median(p5_luma))
    med_p95 = float(np.median(p95_luma))
    if med_p5 > 0.22:
        warnings.append(f"Dark floor p5 median ({med_p5:.3f}) is washed out (> 0.22); target 0.08-0.16.")
    if med_p95 < 0.60:
        warnings.append(f"Highlight p95 median ({med_p95:.3f}) is dim (< 0.60); target 0.72-0.92.")

    safe_zone = analyze_lower_third_safe_zone(luma)
    if safe_zone["clutter_intrusion_frame_count"] > max(5, int(n * 0.03)):
        warnings.append(
            f"Lower-third caption-like high-contrast pixels detected in Reels UI clutter zone (y > 78%) "
            f"on {safe_zone['clutter_intrusion_frame_count']} frames; keep captions inside y=68-75%."
        )

    # Per-shot stats
    per_shot = []
    for s in shots or [{"id": 0, "name": "full_video", "a": 0, "b": n}]:
        a = max(0, int(s["a"]))
        b = min(n, int(s["b"]))
        if a >= b:
            continue
        per_shot.append({
            "id": s.get("id", 0),
            "name": s.get("name", ""),
            "frames": [a, b - 1],
            "luma_p5": round(float(np.median(p5_luma[a:b])), 3),
            "luma_p50": round(float(np.median(p50_luma[a:b])), 3),
            "luma_p95": round(float(np.median(p95_luma[a:b])), 3),
            "sat_p50": round(float(np.median(p50_sat[a:b])), 3),
            "sat_p90": round(float(np.median(p90_sat[a:b])), 3),
        })

    # Generate visual inspection sheets
    contact_path = str(out_dir / "contact_sheet_1fps.png")
    beats_path = str(out_dir / "key_beats_grid.png")
    explicit_beats = [float(x) for x in args.key_beats.split(",") if x.strip()] if args.key_beats else None
    n_thumbs = build_contact_sheet_1fps(frames, fps, contact_path)
    beats_meta = build_key_beats_grid(video_path, specs["duration_s"], fps, p5_luma, p95_luma, shots, explicit_beats, beats_path)

    report = {
        "video": video_path,
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "warnings": warnings,
        "specs": specs,
        "audio": audio_report,
        "frames": {
            "decoded_count": n,
            "unplanned_black_frames": unplanned_black[:30],
            "unplanned_white_frames": unplanned_white[:30],
            "frozen_runs_ge_12f": frozen_runs[:20],
            "unplanned_pop_frames": unplanned_pops[:40],
            "mean_frame_diff": round(float(diff.mean()), 3) if len(diff) else 0.0,
        },
        "luma_stats": {
            "p5_median": round(med_p5, 3),
            "p50_median": round(float(np.median(p50_luma)), 3),
            "p95_median": round(med_p95, 3),
            "sat_p50_median": round(float(np.median(p50_sat)), 3),
            "sat_p90_median": round(float(np.median(p90_sat)), 3),
        },
        "safe_zone": safe_zone,
        "per_shot": per_shot,
        "key_beats": beats_meta,
        "artifacts": {
            "report_json": str(out_dir / "qa_report.json"),
            "contact_sheet_1fps": contact_path,
            "contact_sheet_frames": n_thumbs,
            "key_beats_grid": beats_path,
        },
    }

    report_path = out_dir / "qa_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    status = "PASS" if report["passed"] else "FAIL"
    print(f"[qa_audit] {status} | {w}x{h} @ {fps}fps ({specs['duration_s']}s) | p5={med_p5:.3f} p95={med_p95:.3f}")
    if audio_report.get("present") and not args.expect_silent:
        print(
            f"[qa_audit] Audio: I={audio_report.get('integrated_lufs')} LUFS | "
            f"LRA={audio_report.get('lra_lu')} LU | TP={audio_report.get('true_peak_dbfs')} dBFS"
        )
    if hard_failures:
        for fmsg in hard_failures:
            print(f"[qa_audit] HARD FAIL: {fmsg}", file=sys.stderr)
    if warnings:
        for wmsg in warnings:
            print(f"[qa_audit] WARNING:   {wmsg}")
    print(f"[qa_audit] Report: {report_path}")
    print(f"[qa_audit] Sheets: {contact_path} | {beats_path}")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
