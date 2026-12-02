#!/usr/bin/env python3
"""
X-Ray — Multi-Video Forensic Visual, Motion & Audio Scanner (Brain A).

Dependencies: Python 3.11+ stdlib + numpy + scipy + pillow (PIL) + system ffmpeg/ffprobe ONLY.
Zero OpenCV (cv2), zero librosa, zero pydub.

Ingests 1–10+ reference videos (recommended: 3–7, sweet spot: 5), measures exact
ground-truth visual, kinetic, typography-zone, and audio craft metrics across all clips,
clusters recurring lighting moods, checks cross-video style cohesion, and exports:
  - forensics.json
  - visuals/cross_video_overview.png
  - visuals/mood_clusters_sheet.png
  - visuals/detail_crops_sheet.png
  - visuals/mood_<k>_rep.png (representative full-res still per mood for look-dev diffing)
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
ndimage: Any = None
fft_mod: Any = None
signal_mod: Any = None
Image: Any = None
ImageDraw: Any = None
ImageFont: Any = None

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"}


def _ensure_deps() -> None:
    global np, ndimage, fft_mod, signal_mod, Image, ImageDraw, ImageFont
    if np is None:
        import numpy as _np
        from scipy import fft as _fft, ndimage as _ndimage, signal as _signal
        from PIL import Image as _Image, ImageDraw as _ImageDraw, ImageFont as _ImageFont

        np = _np
        ndimage = _ndimage
        fft_mod = _fft
        signal_mod = _signal
        Image = _Image
        ImageDraw = _ImageDraw
        ImageFont = _ImageFont


# ---------------------------------------------------------------------------
# Subprocess & Probing Helpers
# ---------------------------------------------------------------------------

def run_cmd(cmd: list[str], binary: bool = False) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=not binary)


def parse_fps(rate_str: str | None) -> float:
    if not rate_str:
        return 0.0
    if "/" in rate_str:
        num, den = rate_str.split("/", 1)
        d = float(den)
        return float(num) / d if d != 0 else 0.0
    return float(rate_str)


def discover_videos(inputs: list[str]) -> list[Path]:
    found: list[Path] = []
    for raw in inputs:
        p = Path(raw)
        if p.is_dir():
            for child in sorted(p.iterdir()):
                if child.is_file() and child.suffix.lower() in VIDEO_EXTS:
                    found.append(child.resolve())
        elif p.is_file() and p.suffix.lower() in VIDEO_EXTS:
            found.append(p.resolve())
    # Deduplicate preserving order
    seen: set[Path] = set()
    unique: list[Path] = []
    for f in found:
        if f not in seen:
            seen.add(f)
            unique.append(f)
    return unique


def probe_video(video_path: Path) -> dict[str, Any]:
    res = run_cmd([
        "ffprobe", "-v", "error",
        "-show_entries",
        "stream=index,codec_type,codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,sample_rate,channels,bit_rate"
        ":format=duration,size,bit_rate",
        "-of", "json", str(video_path),
    ])
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed on {video_path}: {res.stderr.strip()}")
    data = json.loads(res.stdout)
    v_streams = [s for s in data.get("streams", []) if s.get("codec_type") == "video"]
    a_streams = [s for s in data.get("streams", []) if s.get("codec_type") == "audio"]
    if not v_streams:
        raise RuntimeError(f"No video stream in {video_path}")
    v = v_streams[0]
    fmt = data.get("format", {})
    w = int(v.get("width", 0))
    h = int(v.get("height", 0))
    r_fps = parse_fps(v.get("r_frame_rate"))
    avg_fps = parse_fps(v.get("avg_frame_rate"))
    fps = avg_fps if avg_fps > 0 else r_fps
    is_vfr = bool(r_fps > 0 and avg_fps > 0 and abs(r_fps - avg_fps) / max(r_fps, 1e-6) > 0.03)
    duration = float(fmt.get("duration") or 0.0)
    aspect = round(w / h, 4) if h > 0 else 0.0
    if abs(aspect - 9 / 16) < 0.04:
        aspect_label = "9:16"
    elif abs(aspect - 16 / 9) < 0.04:
        aspect_label = "16:9"
    elif abs(aspect - 1.0) < 0.04:
        aspect_label = "1:1"
    elif abs(aspect - 4 / 5) < 0.04:
        aspect_label = "4:5"
    else:
        aspect_label = f"{w}:{h}"
    return {
        "file": video_path.name,
        "path": str(video_path),
        "width": w,
        "height": h,
        "aspect_ratio": aspect,
        "aspect_label": aspect_label,
        "container_fps": round(fps, 3),
        "r_frame_rate": round(r_fps, 3),
        "avg_frame_rate": round(avg_fps, 3),
        "is_vfr": is_vfr,
        "duration_s": round(duration, 3),
        "video_codec": v.get("codec_name"),
        "pix_fmt": v.get("pix_fmt"),
        "has_audio": len(a_streams) > 0,
        "audio_sample_rate": int(a_streams[0].get("sample_rate") or 0) if a_streams else 0,
        "audio_channels": int(a_streams[0].get("channels") or 0) if a_streams else 0,
    }


# ---------------------------------------------------------------------------
# Color & Math Utilities (Pure NumPy)
# ---------------------------------------------------------------------------

def rgb_to_hex(rgb01: tuple[float, float, float] | list[float]) -> str:
    r = int(round(max(0.0, min(1.0, float(rgb01[0]))) * 255))
    g = int(round(max(0.0, min(1.0, float(rgb01[1]))) * 255))
    b = int(round(max(0.0, min(1.0, float(rgb01[2]))) * 255))
    return f"#{r:02X}{g:02X}{b:02X}"


def rgb_array_to_hsv(rgb01: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized RGB [0..1] -> H [0..360), S [0..1], V [0..1]."""
    r, g, b = rgb01[..., 0], rgb01[..., 1], rgb01[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    diff = mx - mn
    s = np.where(mx > 1e-6, diff / np.maximum(mx, 1e-6), 0.0)
    h = np.zeros_like(mx)
    mask = diff > 1e-6
    rm = mask & (mx == r)
    gm = mask & (mx == g) & (~rm)
    bm = mask & (~rm) & (~gm)
    h[rm] = (60.0 * ((g[rm] - b[rm]) / diff[rm]) + 360.0) % 360.0
    h[gm] = (60.0 * ((b[gm] - r[gm]) / diff[gm]) + 120.0) % 360.0
    h[bm] = (60.0 * ((r[bm] - g[bm]) / diff[bm]) + 240.0) % 360.0
    return h, s, mx


def circular_mean_hue_deg(hues_deg: np.ndarray, weights: np.ndarray | None = None) -> float:
    if hues_deg.size == 0:
        return 0.0
    rad = np.deg2rad(hues_deg)
    if weights is not None and np.sum(weights) > 1e-8:
        sin_m = float(np.sum(np.sin(rad) * weights) / np.sum(weights))
        cos_m = float(np.sum(np.cos(rad) * weights) / np.sum(weights))
    else:
        sin_m = float(np.mean(np.sin(rad)))
        cos_m = float(np.mean(np.cos(rad)))
    ang = math.degrees(math.atan2(sin_m, cos_m))
    return round((ang + 360.0) % 360.0, 1)


def hue_to_temperature_label(hue_deg: float, sat: float) -> str:
    if sat < 0.09:
        return "neutral"
    if 195 <= hue_deg < 255:
        return "cool-blue"
    if 255 <= hue_deg < 315:
        return "cool-violet"
    if 150 <= hue_deg < 195:
        return "cool-cyan"
    if 70 <= hue_deg < 150:
        return "green-olive"
    if 20 <= hue_deg < 70:
        return "warm-amber"
    return "warm-red-rose"


def compute_luma(rgb01: np.ndarray) -> np.ndarray:
    return 0.2126 * rgb01[..., 0] + 0.7152 * rgb01[..., 1] + 0.0722 * rgb01[..., 2]


def hasler_susstrunk_colorfulness(rgb01: np.ndarray) -> float:
    """Perceptual colorfulness index (0 = grayscale, ~15–30 = muted, ~50–90 = vibrant)."""
    r = rgb01[..., 0] * 255.0
    g = rgb01[..., 1] * 255.0
    b = rgb01[..., 2] * 255.0
    rg = r - g
    yb = 0.5 * (r + g) - b
    std_root = math.sqrt(float(np.var(rg) + np.var(yb)))
    mean_root = math.sqrt(float(np.mean(rg) ** 2 + np.mean(yb) ** 2))
    return round(std_root + 0.3 * mean_root, 2)


# ---------------------------------------------------------------------------
# Frame Extraction via FFmpeg Pipes (Fast, Zero Temp Clutter)
# ---------------------------------------------------------------------------

def _scaled_dims(src_w: int, src_h: int, target_w: int) -> tuple[int, int]:
    tw = max(32, (target_w // 2) * 2)
    th = max(32, (int(round(src_h * (tw / max(1, src_w)))) // 2) * 2)
    return tw, th


def extract_rgb_stream(
    video_path: Path,
    src_w: int,
    src_h: int,
    target_w: int,
    vf_prefix: str,
    ss: float | None = None,
    t_dur: float | None = None,
    max_frames: int = 120,
) -> np.ndarray:
    tw, th = _scaled_dims(src_w, src_h, target_w)
    vf = f"{vf_prefix},scale={tw}:{th}:flags=bilinear" if vf_prefix else f"scale={tw}:{th}:flags=bilinear"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    if ss is not None and ss > 0:
        cmd += ["-ss", f"{ss:.3f}"]
    cmd += ["-i", str(video_path)]
    if t_dur is not None and t_dur > 0:
        cmd += ["-t", f"{t_dur:.3f}"]
    cmd += ["-vf", vf, "-frames:v", str(max_frames), "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]
    res = run_cmd(cmd, binary=True)
    if res.returncode != 0 or not res.stdout:
        return np.zeros((0, th, tw, 3), dtype=np.uint8)
    frame_bytes = tw * th * 3
    n = len(res.stdout) // frame_bytes
    if n <= 0:
        return np.zeros((0, th, tw, 3), dtype=np.uint8)
    arr = np.frombuffer(res.stdout[: n * frame_bytes], dtype=np.uint8)
    return arr.reshape((n, th, tw, 3))


def extract_single_frame_fullres(video_path: Path, timestamp_s: float, max_w: int = 1080) -> np.ndarray | None:
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-ss", f"{max(0.0, timestamp_s):.3f}",
        "-i", str(video_path),
        "-vf", f"scale='min({max_w},iw)':-2",
        "-frames:v", "1",
        "-f", "image2pipe", "-vcodec", "png", "pipe:1",
    ]
    res = run_cmd(cmd, binary=True)
    if res.returncode != 0 or not res.stdout:
        return None
    import io
    im = Image.open(io.BytesIO(res.stdout)).convert("RGB")
    return np.asarray(im, dtype=np.uint8)


# ---------------------------------------------------------------------------
# Shot-Boundary & Effective FPS Forensics
# ---------------------------------------------------------------------------

def detect_shots(video_path: Path, duration_s: float, scdet_threshold: float = 12.0) -> dict[str, Any]:
    res = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(video_path),
        "-vf", f"fps=10,scdet=t={scdet_threshold}",
        "-f", "null", "-",
    ])
    cuts: list[float] = []
    for m in re.finditer(r"lavfi\.scd\.time:\s*([0-9]+(?:\.[0-9]+)?)", res.stderr):
        t = float(m.group(1))
        if 0.15 < t < max(0.2, duration_s - 0.15):
            if not cuts or (t - cuts[-1]) >= 0.25:
                cuts.append(round(t, 3))

    boundaries = [0.0] + cuts + [round(duration_s, 3)]
    shot_durs = [round(boundaries[i + 1] - boundaries[i], 3) for i in range(len(boundaries) - 1) if boundaries[i + 1] > boundaries[i]]
    if not shot_durs:
        shot_durs = [round(duration_s, 3)]

    cut_count = len(cuts)
    cuts_per_min = round(cut_count / max(duration_s / 60.0, 1e-4), 2)
    hook_cuts = sum(1 for c in cuts if c <= 5.0)
    body_dur = max(0.5, duration_s - 5.0)
    body_cuts = sum(1 for c in cuts if c > 5.0)
    body_cpm = round(body_cuts / (body_dur / 60.0), 2)

    if cuts_per_min < 8.0:
        pacing_class = "glider"
    elif cuts_per_min < 22.0:
        pacing_class = "whip-hybrid"
    else:
        pacing_class = "fast-cut"

    return {
        "cut_count": cut_count,
        "cut_timestamps_s": cuts,
        "cuts_per_min": cuts_per_min,
        "hook_cuts_0_5s": hook_cuts,
        "body_cuts_per_min": body_cpm,
        "median_shot_s": round(float(np.median(shot_durs)), 3),
        "mean_shot_s": round(float(np.mean(shot_durs)), 3),
        "min_shot_s": round(float(np.min(shot_durs)), 3),
        "max_shot_s": round(float(np.max(shot_durs)), 3),
        "pacing_class": pacing_class,
        "shot_midpoints_s": [
            round((boundaries[i] + boundaries[i + 1]) * 0.5, 3)
            for i in range(len(boundaries) - 1)
        ],
    }


def measure_effective_fps(video_path: Path, meta: dict[str, Any]) -> dict[str, Any]:
    """Detect whether container FPS hides stepped animation (e.g., 12/15 fps 'on twos' inside 30 fps)."""
    dur = meta["duration_s"]
    c_fps = meta["container_fps"] or 30.0
    probe_dur = min(2.5, max(0.8, dur * 0.4))
    start_t = max(0.0, min(dur * 0.35, dur - probe_dur))
    max_f = min(150, int(round(c_fps * probe_dur)) + 2)
    frames = extract_rgb_stream(
        video_path, meta["width"], meta["height"], target_w=160,
        vf_prefix="", ss=start_t, t_dur=probe_dur, max_frames=max_f,
    )
    if frames.shape[0] < 6:
        return {
            "container_fps": c_fps,
            "effective_fps": c_fps,
            "unique_frame_ratio": 1.0,
            "stepped_animation": False,
        }
    f01 = frames.astype(np.float32) / 255.0
    diffs = np.mean(np.abs(f01[1:] - f01[:-1]), axis=(1, 2, 3))
    # Exclude completely static pauses from stepped-cadence test only if >85% frozen
    active = diffs > 0.0025
    ratio = float(np.mean(active))
    eff_fps = round(c_fps * ratio, 2)
    stepped = bool(c_fps >= 23.0 and 0.25 <= ratio <= 0.68)
    return {
        "container_fps": round(c_fps, 2),
        "effective_fps": eff_fps,
        "unique_frame_ratio": round(ratio, 3),
        "stepped_animation": stepped,
    }


# ---------------------------------------------------------------------------
# Frame-Level Color, Surface, Ink, Grain & DOF Forensics
# ---------------------------------------------------------------------------

def analyze_frame_color(rgb_u8: np.ndarray) -> dict[str, Any]:
    rgb01 = rgb_u8.astype(np.float32) / 255.0
    luma = compute_luma(rgb01)
    h_arr, s_arr, _ = rgb_array_to_hsv(rgb01)

    p5, p25, p50, p75, p95 = [float(np.percentile(luma, q)) for q in (5, 25, 50, 75, 95)]
    sat_p50 = float(np.percentile(s_arr, 50))
    sat_p90 = float(np.percentile(s_arr, 90))

    # Shadow chromaticity (bottom 20% luma, ignoring pure black letterbox)
    p20 = float(np.percentile(luma, 20))
    sh_mask = (luma <= max(p20, 0.06)) & (luma > 0.015)
    if np.count_nonzero(sh_mask) < 25:
        sh_mask = luma <= max(p25, 0.12)
    sh_rgb = np.median(rgb01[sh_mask], axis=0) if np.any(sh_mask) else np.array([0.1, 0.1, 0.15])
    sh_hue = circular_mean_hue_deg(h_arr[sh_mask], s_arr[sh_mask]) if np.any(sh_mask) else 220.0
    sh_sat = float(np.median(s_arr[sh_mask])) if np.any(sh_mask) else 0.0

    # Highlight chromaticity (top 20% luma, ignoring clipped white text)
    p80 = float(np.percentile(luma, 80))
    hi_mask = (luma >= min(p80, 0.94)) & (luma < 0.985)
    if np.count_nonzero(hi_mask) < 25:
        hi_mask = luma >= min(p75, 0.85)
    hi_rgb = np.median(rgb01[hi_mask], axis=0) if np.any(hi_mask) else np.array([0.9, 0.88, 0.84])
    hi_hue = circular_mean_hue_deg(h_arr[hi_mask], s_arr[hi_mask]) if np.any(hi_mask) else 40.0
    hi_sat = float(np.median(s_arr[hi_mask])) if np.any(hi_mask) else 0.0

    # Sky / Upper background gradient stops
    H = rgb01.shape[0]
    top_band = rgb01[: max(2, int(H * 0.16)), :, :]
    hor_band = rgb01[int(H * 0.16) : max(4, int(H * 0.34)), :, :]
    sky_zenith = np.median(top_band.reshape(-1, 3), axis=0)
    sky_horizon = np.median(hor_band.reshape(-1, 3), axis=0)
    mid_rgb = np.median(rgb01.reshape(-1, 3), axis=0)

    # Bloom halo proxy: ratio of near-clipped brights with soft bright surround
    bright_core = luma > 0.92
    bright_halo = (luma > 0.72) & (luma <= 0.92)
    bloom_proxy = float(np.mean(bright_core)) * 0.6 + float(np.mean(bright_halo)) * 0.4

    return {
        "luma_p5": round(p5, 4),
        "luma_p25": round(p25, 4),
        "luma_p50": round(p50, 4),
        "luma_p75": round(p75, 4),
        "luma_p95": round(p95, 4),
        "contrast_span": round(p95 - p5, 4),
        "sat_p50": round(sat_p50, 4),
        "sat_p90": round(sat_p90, 4),
        "colorfulness": hasler_susstrunk_colorfulness(rgb01),
        "shadow_rgb": [round(float(x), 4) for x in sh_rgb],
        "shadow_hex": rgb_to_hex(sh_rgb),
        "shadow_hue_deg": sh_hue,
        "shadow_sat": round(sh_sat, 4),
        "shadow_temp": hue_to_temperature_label(sh_hue, sh_sat),
        "highlight_rgb": [round(float(x), 4) for x in hi_rgb],
        "highlight_hex": rgb_to_hex(hi_rgb),
        "highlight_hue_deg": hi_hue,
        "highlight_sat": round(hi_sat, 4),
        "highlight_temp": hue_to_temperature_label(hi_hue, hi_sat),
        "sky_zenith_rgb": [round(float(x), 4) for x in sky_zenith],
        "sky_zenith_hex": rgb_to_hex(sky_zenith),
        "sky_horizon_rgb": [round(float(x), 4) for x in sky_horizon],
        "sky_horizon_hex": rgb_to_hex(sky_horizon),
        "midtone_rgb": [round(float(x), 4) for x in mid_rgb],
        "midtone_hex": rgb_to_hex(mid_rgb),
        "bloom_proxy": round(bloom_proxy, 4),
    }


def analyze_surface_and_ink(rgb_u8: np.ndarray) -> dict[str, Any]:
    """Measure dark-ink outline density (center subject vs world perimeter), grain, DOF & vignette."""
    rgb01 = rgb_u8.astype(np.float32) / 255.0
    H, W = rgb01.shape[:2]
    luma = compute_luma(rgb01)

    gx = ndimage.sobel(luma, axis=1)
    gy = ndimage.sobel(luma, axis=0)
    grad = np.hypot(gx, gy)

    # Strong edges and dark ink strokes adjacent to strong edges
    strong_edge = grad > 0.22
    dark_px = luma < 0.14
    dark_near_edge = dark_px & ndimage.binary_dilation(strong_edge, iterations=2)

    # Center Subject Zone vs Outer World Perimeter
    cy0, cy1 = int(H * 0.20), int(H * 0.72)
    cx0, cx1 = int(W * 0.22), int(W * 0.78)
    center_mask = np.zeros((H, W), dtype=bool)
    center_mask[cy0:cy1, cx0:cx1] = True
    # Exclude lower-third caption strip from world perimeter ink measurement
    outer_mask = (~center_mask)
    outer_mask[int(H * 0.62) : int(H * 0.85), :] = False

    subj_ink = float(np.mean(dark_near_edge[center_mask])) if np.any(center_mask) else 0.0
    world_ink = float(np.mean(dark_near_edge[outer_mask])) if np.any(outer_mask) else 0.0
    ink_ratio = round(subj_ink / max(world_ink, 1e-4), 2)

    # Estimate dark-stroke width in pixels normalized to 1080px frame width
    # Distance transform inside dark_near_edge gives half-width of ink strokes
    if np.count_nonzero(dark_near_edge) > 40:
        dist = ndimage.distance_transform_edt(dark_near_edge)
        stroke_half = float(np.percentile(dist[dark_near_edge], 75))
        ink_px_native = max(1.0, stroke_half * 2.0)
        ink_px_1080w = round(ink_px_native * (1080.0 / max(W, 1)), 1)
    else:
        ink_px_1080w = 0.0

    # Immerkaer-style fast high-pass Laplacian grain estimator (robust MAD)
    lap_kernel = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], dtype=np.float32)
    highpass = np.abs(ndimage.convolve(luma, lap_kernel, mode="reflect"))
    # Evaluate noise in low-gradient flat regions to avoid counting edges as grain
    flat_mask = grad < np.percentile(grad, 45)
    if np.count_nonzero(flat_mask) > 50:
        grain_sigma = float(np.median(highpass[flat_mask]) * math.sqrt(math.pi / 2.0) / 6.0)
    else:
        grain_sigma = float(np.median(highpass) * math.sqrt(math.pi / 2.0) / 6.0)

    # DOF sharpness ratio: center Laplacian variance vs top/bottom edge bands
    lap3 = ndimage.laplace(luma)
    center_sharp = float(np.var(lap3[cy0:cy1, cx0:cx1]))
    top_sharp = float(np.var(lap3[: max(4, int(H * 0.16)), :]))
    bot_sharp = float(np.var(lap3[int(H * 0.84) :, :]))
    edge_sharp = max(1e-6, 0.5 * (top_sharp + bot_sharp))
    dof_ratio = round(min(25.0, center_sharp / edge_sharp), 2)

    # Vignette proxy: corner mean luma / center mean luma
    ch, cw = max(4, int(H * 0.12)), max(4, int(W * 0.12))
    corners = np.concatenate([
        luma[:ch, :cw].ravel(), luma[:ch, -cw:].ravel(),
        luma[-ch:, :cw].ravel(), luma[-ch:, -cw:].ravel(),
    ])
    c_luma = float(np.mean(luma[cy0:cy1, cx0:cx1]))
    vignette_ratio = round(float(np.mean(corners)) / max(c_luma, 0.05), 3)

    return {
        "edge_density": round(float(np.mean(strong_edge)), 4),
        "subject_ink_density": round(subj_ink, 4),
        "world_ink_density": round(world_ink, 4),
        "subject_to_world_ink_ratio": ink_ratio,
        "estimated_ink_px_1080w": min(18.0, ink_px_1080w),
        "grain_sigma": round(grain_sigma, 5),
        "dof_center_to_edge_ratio": dof_ratio,
        "vignette_corner_to_center": vignette_ratio,
    }


# ---------------------------------------------------------------------------
# Camera Kinetics (2D FFT Phase Correlation — Pure SciPy)
# ---------------------------------------------------------------------------

def _phase_corr_shift(img_a: np.ndarray, img_b: np.ndarray, window: np.ndarray) -> tuple[float, float, float]:
    """Return (dx, dy, peak_confidence) via normalized 2D FFT phase correlation."""
    a = (img_a - float(np.mean(img_a))) * window
    b = (img_b - float(np.mean(img_b))) * window
    fa = fft_mod.rfft2(a)
    fb = fft_mod.rfft2(b)
    cross = fa * np.conj(fb)
    denom = np.abs(cross)
    cross_norm = cross / np.maximum(denom, 1e-8)
    corr = fft_mod.irfft2(cross_norm, s=a.shape)
    H, W = a.shape
    peak_idx = int(np.argmax(corr))
    py, px = divmod(peak_idx, W)
    peak_val = float(corr[py, px])
    dy = float(py if py <= H // 2 else py - H)
    dx = float(px if px <= W // 2 else px - W)
    return dx, dy, peak_val


def measure_camera_kinetics(video_path: Path, meta: dict[str, Any]) -> dict[str, Any]:
    """Measure global camera pan/glide/whip-pan & creeping drift via 6 fps FFT phase correlation."""
    dur = meta["duration_s"]
    sample_dur = min(14.0, max(2.0, dur))
    start_t = max(0.0, (dur - sample_dur) * 0.25)
    sample_fps = 6.0
    frames = extract_rgb_stream(
        video_path, meta["width"], meta["height"], target_w=200,
        vf_prefix=f"fps={sample_fps}", ss=start_t, t_dur=sample_dur, max_frames=90,
    )
    if frames.shape[0] < 4:
        return {
            "median_pan_pct_per_s": 0.0,
            "p90_pan_pct_per_s": 0.0,
            "static_pct": 100.0,
            "creeping_drift_pct": 0.0,
            "smooth_glide_pct": 0.0,
            "whip_pan_pct": 0.0,
            "flash_transition_count": 0,
        }
    f01 = frames.astype(np.float32) / 255.0
    luma_seq = compute_luma(f01)
    H, W = luma_seq.shape[1], luma_seq.shape[2]
    win = np.outer(np.hanning(H), np.hanning(W)).astype(np.float32)

    speeds_pct_s: list[float] = []
    flash_count = 0
    luma_means = np.mean(luma_seq, axis=(1, 2))
    for i in range(1, luma_seq.shape[0] - 1):
        if luma_means[i] > 0.85 and (luma_means[i] - 0.5 * (luma_means[i - 1] + luma_means[i + 1])) > 0.25:
            flash_count += 1

    for i in range(luma_seq.shape[0] - 1):
        # Skip hard cuts (low phase-correlation confidence or huge pixel diff)
        mad = float(np.mean(np.abs(luma_seq[i + 1] - luma_seq[i])))
        if mad > 0.28:
            continue
        dx, dy, conf = _phase_corr_shift(luma_seq[i], luma_seq[i + 1], win)
        if conf < 0.04:
            continue
        disp_pct = math.hypot(dx / W, dy / H) * 100.0 * sample_fps
        speeds_pct_s.append(disp_pct)

    if not speeds_pct_s:
        speeds_pct_s = [0.0]

    arr = np.array(speeds_pct_s, dtype=np.float32)
    static_pct = float(np.mean(arr < 1.2) * 100.0)
    drift_pct = float(np.mean((arr >= 1.2) & (arr < 10.0)) * 100.0)
    glide_pct = float(np.mean((arr >= 10.0) & (arr < 45.0)) * 100.0)
    whip_pct = float(np.mean(arr >= 45.0) * 100.0)

    return {
        "median_pan_pct_per_s": round(float(np.median(arr)), 2),
        "p90_pan_pct_per_s": round(float(np.percentile(arr, 90)), 2),
        "static_pct": round(static_pct, 1),
        "creeping_drift_pct": round(drift_pct, 1),
        "smooth_glide_pct": round(glide_pct, 1),
        "whip_pan_pct": round(whip_pct, 1),
        "flash_transition_count": flash_count,
    }


# ---------------------------------------------------------------------------
# Caption & HUD Safe-Zone Band Detector
# ---------------------------------------------------------------------------

def detect_caption_and_hud_bands(frames_u8: np.ndarray) -> dict[str, Any]:
    """Locate recurring crisp high-contrast text/HUD Y-bands across sampled video frames."""
    if frames_u8.shape[0] < 2:
        return {
            "caption_detected": False,
            "caption_y_percent": 69.5,
            "caption_confidence": 0.0,
            "top_hud_detected": False,
            "top_hud_y_percent": 10.0,
        }
    f01 = frames_u8.astype(np.float32) / 255.0
    luma = compute_luma(f01)
    N, H, W = luma.shape
    # Center 76% horizontally (avoid edge UI chrome)
    x0, x1 = int(W * 0.12), int(W * 0.88)
    luma_c = luma[:, :, x0:x1]

    # Crisp text signature: bright white/yellow core adjacent to dark stroke/shadow
    bright = luma_c > 0.84
    dark = luma_c < 0.16
    # Horizontal & vertical 2-px proximity via slicing
    text_hits = np.zeros_like(bright, dtype=np.float32)
    for dy, dx in ((0, 2), (0, -2), (2, 0), (-2, 0), (1, 1), (-1, -1)):
        shifted_dark = np.roll(np.roll(dark, dy, axis=1), dx, axis=2)
        text_hits += (bright & shifted_dark).astype(np.float32)
    text_mask = (text_hits >= 1.0).astype(np.float32)

    # Temporal churn weighting: dynamic captions change between frames whereas static watermarks don't
    temporal_std = np.std(luma_c, axis=0)
    churn_weight = np.clip(temporal_std * 4.0, 0.25, 1.5)
    weighted_map = np.mean(text_mask, axis=0) * churn_weight

    # Aggregate into 50 horizontal 2% bands
    n_bands = 50
    band_scores = np.zeros(n_bands, dtype=np.float32)
    for b in range(n_bands):
        y0 = int(H * (b / n_bands))
        y1 = max(y0 + 1, int(H * ((b + 1) / n_bands)))
        band_scores[b] = float(np.mean(weighted_map[y0:y1, :]))

    # Lower / center-lower caption zone: y in [48%, 88%] -> bands 24..43
    cap_slice = band_scores[24:44]
    peak_local = int(np.argmax(cap_slice))
    peak_band = 24 + peak_local
    peak_val = float(cap_slice[peak_local])
    bg_median = float(np.median(band_scores))
    cap_conf = round(min(1.0, max(0.0, (peak_val - bg_median) / max(bg_median + 0.008, 0.012))), 3)
    cap_y = round((peak_band + 0.5) * (100.0 / n_bands), 1)
    cap_detected = bool(peak_val > 0.006 and cap_conf >= 0.28)

    # Top HUD zone: y in [4%, 20%] -> bands 2..9
    top_slice = band_scores[2:10]
    top_local = int(np.argmax(top_slice))
    top_val = float(top_slice[top_local])
    top_hud_detected = bool(top_val > 0.007 and top_val > bg_median * 1.45)
    top_hud_y = round((2 + top_local + 0.5) * (100.0 / n_bands), 1)

    return {
        "caption_detected": cap_detected,
        "caption_y_percent": cap_y if cap_detected else 69.5,
        "caption_confidence": cap_conf,
        "top_hud_detected": top_hud_detected,
        "top_hud_y_percent": top_hud_y,
    }


# ---------------------------------------------------------------------------
# Audio Forensics (EBU R128 + Silence Windows + Spectral-Flux SFX Density)
# ---------------------------------------------------------------------------

def analyze_audio(video_path: Path, meta: dict[str, Any]) -> dict[str, Any]:
    if not meta.get("has_audio"):
        return {
            "has_audio": False,
            "integrated_lufs": None,
            "lra_lu": None,
            "true_peak_dbfs": None,
            "mute_windows_02_06s": 0,
            "sfx_transient_hits_per_s": 0.0,
            "voice_band_ratio": 0.0,
            "loudness_profile": "silent",
        }

    # 1. EBU R128 Loudness
    e_res = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(video_path),
        "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-",
    ])
    stderr = e_res.stderr
    tail = stderr[stderr.rfind("Summary:") :] if "Summary:" in stderr else stderr

    def _grab(pat: str) -> float | None:
        m = re.search(pat, tail)
        return float(m.group(1)) if m else None

    i_lufs = _grab(r"I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS")
    lra = _grab(r"LRA:\s*([-+]?\d+(?:\.\d+)?)\s*LU")
    tp = _grab(r"Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS")

    # 2. Silence / Pre-punchline Mute Windows
    s_res = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(video_path),
        "-map", "0:a:0", "-af", "silencedetect=n=-42dB:d=0.18", "-f", "null", "-",
    ])
    mute_durs = [float(m.group(1)) for m in re.finditer(r"silence_duration:\s*([0-9.]+)", s_res.stderr)]
    punchline_mutes = sum(1 for d in mute_durs if 0.18 <= d <= 0.70)

    # 3. Spectral-Flux SFX Onset Rate & Voice-Band Energy Ratio via 16kHz PCM pipe
    sr = 16000
    pcm_res = run_cmd([
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", str(video_path), "-map", "0:a:0",
        "-ac", "1", "-ar", str(sr), "-f", "f32le", "pipe:1",
    ], binary=True)
    hits_per_s = 0.0
    voice_ratio = 0.0
    if pcm_res.returncode == 0 and len(pcm_res.stdout) >= sr * 4:
        wav = np.frombuffer(pcm_res.stdout, dtype=np.float32)
        dur_a = len(wav) / float(sr)
        freqs, _, Zxx = signal_mod.stft(wav, fs=sr, nperseg=512, noverlap=256)
        mag = np.abs(Zxx)
        # Positive spectral flux across frames
        flux = np.sum(np.maximum(0.0, mag[:, 1:] - mag[:, :-1]), axis=0)
        if flux.size > 10:
            # Local adaptive threshold (median + 1.8 * MAD)
            med = float(np.median(flux))
            mad = float(np.median(np.abs(flux - med))) + 1e-6
            thresh = med + 2.4 * mad
            peaks, _ = signal_mod.find_peaks(flux, height=thresh, distance=max(2, int(0.18 * (sr / 256))))
            hits_per_s = round(len(peaks) / max(dur_a, 0.5), 2)
        power = mag ** 2
        total_p = float(np.sum(power)) + 1e-12
        v_mask = (freqs >= 300.0) & (freqs <= 3400.0)
        voice_ratio = round(float(np.sum(power[v_mask, :]) / total_p), 3)

    if i_lufs is None:
        profile = "broadcast"
    elif i_lufs >= -12.3:
        profile = "mobile-hot"
    elif i_lufs >= -16.5:
        profile = "broadcast"
    else:
        profile = "cinematic-wide"

    return {
        "has_audio": True,
        "integrated_lufs": round(i_lufs, 2) if i_lufs is not None else None,
        "lra_lu": round(lra, 2) if lra is not None else None,
        "true_peak_dbfs": round(tp, 2) if tp is not None else None,
        "mute_windows_02_06s": punchline_mutes,
        "sfx_transient_hits_per_s": hits_per_s,
        "voice_band_ratio": voice_ratio,
        "loudness_profile": profile,
    }


# ---------------------------------------------------------------------------
# Multi-Mood K-Means++ Clustering Across All Videos (Pure NumPy)
# ---------------------------------------------------------------------------

def _kmeans_pp(X: np.ndarray, k: int, seed: int = 42, iters: int = 25) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    n = X.shape[0]
    k = max(1, min(k, n))
    centers = np.empty((k, X.shape[1]), dtype=np.float64)
    centers[0] = X[int(rng.integers(0, n))]
    for c in range(1, k):
        d2 = np.min(np.sum((X[:, None, :] - centers[None, :c, :]) ** 2, axis=2), axis=1)
        probs = d2 / max(float(np.sum(d2)), 1e-12)
        if not np.isfinite(probs).all() or np.sum(probs) <= 0:
            centers[c] = X[int(rng.integers(0, n))]
        else:
            centers[c] = X[int(rng.choice(n, p=probs))]

    labels = np.zeros(n, dtype=np.int32)
    for _ in range(iters):
        dists = np.sum((X[:, None, :] - centers[None, :, :]) ** 2, axis=2)
        new_labels = np.argmin(dists, axis=1).astype(np.int32)
        if np.array_equal(new_labels, labels):
            break
        labels = new_labels
        for c in range(k):
            pts = X[labels == c]
            if len(pts) > 0:
                centers[c] = np.mean(pts, axis=0)
    return labels, centers


def _silhouette_score(X: np.ndarray, labels: np.ndarray) -> float:
    unique = np.unique(labels)
    if len(unique) < 2 or len(X) <= len(unique):
        return -1.0
    D = np.sqrt(np.maximum(0.0, np.sum((X[:, None, :] - X[None, :, :]) ** 2, axis=2)))
    scores: list[float] = []
    for i in range(len(X)):
        own = labels == labels[i]
        a = float(np.mean(D[i, own & (np.arange(len(X)) != i)])) if np.sum(own) > 1 else 0.0
        b = min(float(np.mean(D[i, labels == c])) for c in unique if c != labels[i])
        scores.append((b - a) / max(a, b, 1e-8))
    return float(np.mean(scores))


def _name_mood_cluster(stats: dict[str, Any], idx: int, used_names: set[str]) -> str:
    p50 = stats["luma_p50"]
    sat = stats["sat_p50"]
    hi_temp = stats["highlight_temp"]
    sh_temp = stats["shadow_temp"]
    if p50 < 0.16 and sat >= 0.35:
        base = "darkNeon"
    elif p50 < 0.24:
        base = "nightPractical"
    elif hi_temp in ("warm-amber", "warm-red-rose") and sh_temp in ("cool-violet", "cool-blue") and p50 < 0.50:
        base = "goldenBacklit"
    elif sat < 0.18 and 0.24 <= p50 <= 0.58:
        base = "overcastMuted"
    elif p50 >= 0.58:
        base = "highKeyBright"
    elif sh_temp in ("cool-blue", "cool-cyan"):
        base = "dayCoolShadow"
    else:
        base = f"mood{idx + 1}"
    name = base
    n = 2
    while name in used_names:
        name = f"{base}{n}"
        n += 1
    used_names.add(name)
    return name


def cluster_moods(
    frame_records: list[dict[str, Any]],
    moods_arg: str = "auto",
) -> list[dict[str, Any]]:
    if not frame_records:
        return []
    feats = np.array([
        [
            r["color"]["luma_p5"] * 1.4,
            r["color"]["luma_p50"] * 2.0,
            r["color"]["luma_p95"] * 1.2,
            r["color"]["sat_p50"] * 1.5,
            *r["color"]["shadow_rgb"],
            *r["color"]["highlight_rgb"],
            *r["color"]["sky_zenith_rgb"],
        ]
        for r in frame_records
    ], dtype=np.float64)

    n = len(frame_records)
    if moods_arg == "auto":
        if n < 8:
            best_k = min(2, n)
        else:
            # Check if frames are already very homogeneous (single-mood studio)
            spread = float(np.mean(np.std(feats[:, :4], axis=0)))
            if spread < 0.08:
                best_k = 1
            else:
                best_k = 2
                best_score = -2.0
                for k in range(2, min(6, n // 3 + 1)):
                    lbl, _ = _kmeans_pp(feats, k)
                    if len(np.unique(lbl)) < k:
                        continue
                    sc = _silhouette_score(feats, lbl)
                    if sc > best_score:
                        best_score = sc
                        best_k = k
    else:
        best_k = max(1, min(int(moods_arg), n))

    labels, centers = _kmeans_pp(feats, best_k)
    clusters: list[dict[str, Any]] = []
    used_names: set[str] = set()

    # Sort clusters by frequency descending
    counts = [(c, int(np.sum(labels == c))) for c in range(best_k)]
    counts.sort(key=lambda x: x[1], reverse=True)

    for rank, (c_idx, count) in enumerate(counts):
        idxs = np.where(labels == c_idx)[0]
        if len(idxs) == 0:
            continue
        recs = [frame_records[int(i)] for i in idxs]
        # Representative frames closest to centroid (up to 3, preferring distinct videos)
        dists = np.sum((feats[idxs] - centers[c_idx]) ** 2, axis=1)
        order = np.argsort(dists)
        rep_indices: list[int] = []
        seen_vids: set[str] = set()
        for oi in order:
            r_global = int(idxs[int(oi)])
            vname = frame_records[r_global]["video"]
            if vname not in seen_vids or len(rep_indices) < 3:
                if vname not in seen_vids:
                    seen_vids.add(vname)
                    rep_indices.append(r_global)
            if len(rep_indices) >= 3:
                break
        for oi in order:
            if len(rep_indices) >= 3:
                break
            r_global = int(idxs[int(oi)])
            if r_global not in rep_indices:
                rep_indices.append(r_global)

        med = lambda key: round(float(np.median([r["color"][key] for r in recs])), 4)
        med_rgb = lambda key: [round(float(x), 4) for x in np.median([r["color"][key] for r in recs], axis=0)]

        sh_rgb = med_rgb("shadow_rgb")
        hi_rgb = med_rgb("highlight_rgb")
        sz_rgb = med_rgb("sky_zenith_rgb")
        shz_rgb = med_rgb("sky_horizon_rgb")
        mid_rgb = med_rgb("midtone_rgb")

        sh_hue = circular_mean_hue_deg(
            np.array([r["color"]["shadow_hue_deg"] for r in recs]),
            np.array([r["color"]["shadow_sat"] for r in recs]),
        )
        hi_hue = circular_mean_hue_deg(
            np.array([r["color"]["highlight_hue_deg"] for r in recs]),
            np.array([r["color"]["highlight_sat"] for r in recs]),
        )
        sh_sat = med("shadow_sat")
        hi_sat = med("highlight_sat")
        sh_temp = hue_to_temperature_label(sh_hue, sh_sat)
        hi_temp = hue_to_temperature_label(hi_hue, hi_sat)

        vids_present = sorted({r["video"] for r in recs})
        stats = {
            "mood_key": f"mood_{rank}",
            "share_pct": round(100.0 * count / n, 1),
            "frame_count": count,
            "videos_present": vids_present,
            "luma_p5": med("luma_p5"),
            "luma_p50": med("luma_p50"),
            "luma_p95": med("luma_p95"),
            "sat_p50": med("sat_p50"),
            "sat_p90": med("sat_p90"),
            "shadow_rgb": sh_rgb,
            "shadow_hex": rgb_to_hex(sh_rgb),
            "shadow_hue_deg": sh_hue,
            "shadow_sat": sh_sat,
            "shadow_temp": sh_temp,
            "highlight_rgb": hi_rgb,
            "highlight_hex": rgb_to_hex(hi_rgb),
            "highlight_hue_deg": hi_hue,
            "highlight_sat": hi_sat,
            "highlight_temp": hi_temp,
            "sky_zenith_rgb": sz_rgb,
            "sky_zenith_hex": rgb_to_hex(sz_rgb),
            "sky_horizon_rgb": shz_rgb,
            "sky_horizon_hex": rgb_to_hex(shz_rgb),
            "midtone_rgb": mid_rgb,
            "midtone_hex": rgb_to_hex(mid_rgb),
            "bloom_proxy": med("bloom_proxy"),
            "rep_indices": rep_indices,
            "primary_rep": {
                "video": frame_records[rep_indices[0]]["video"],
                "timestamp_s": frame_records[rep_indices[0]]["timestamp_s"],
            },
        }
        stats["suggested_id"] = _name_mood_cluster(stats, rank, used_names)
        clusters.append(stats)

    return clusters


# ---------------------------------------------------------------------------
# Cross-Video Cohesion & Invariant Aggregator
# ---------------------------------------------------------------------------

def aggregate_invariants(video_reports: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    def _med(vals: list[float]) -> float:
        clean = [v for v in vals if v is not None]
        return round(float(np.median(clean)), 3) if clean else 0.0

    def _iqr(vals: list[float]) -> float:
        clean = [v for v in vals if v is not None]
        if len(clean) < 2:
            return 0.0
        return round(float(np.percentile(clean, 75) - np.percentile(clean, 25)), 3)

    aspects = [v["meta"]["aspect_label"] for v in video_reports]
    dominant_aspect = max(set(aspects), key=aspects.count)
    aspect_agreement = aspects.count(dominant_aspect) / len(aspects)

    widths = [v["meta"]["width"] for v in video_reports]
    heights = [v["meta"]["height"] for v in video_reports]
    fps_list = [v["meta"]["container_fps"] for v in video_reports]
    eff_fps_list = [v["effective_fps"]["effective_fps"] for v in video_reports]
    stepped_votes = sum(1 for v in video_reports if v["effective_fps"]["stepped_animation"])

    luma_p5s = [v["color_summary"]["luma_p5"] for v in video_reports]
    luma_p50s = [v["color_summary"]["luma_p50"] for v in video_reports]
    luma_p95s = [v["color_summary"]["luma_p95"] for v in video_reports]
    sats = [v["color_summary"]["sat_p50"] for v in video_reports]
    colorfulness = [v["color_summary"]["colorfulness"] for v in video_reports]
    sh_hues = [v["color_summary"]["shadow_hue_deg"] for v in video_reports]
    sh_sats = [v["color_summary"]["shadow_sat"] for v in video_reports]
    hi_hues = [v["color_summary"]["highlight_hue_deg"] for v in video_reports]
    hi_sats = [v["color_summary"]["highlight_sat"] for v in video_reports]

    cpm_list = [v["shots"]["cuts_per_min"] for v in video_reports]
    hook_cuts = [v["shots"]["hook_cuts_0_5s"] for v in video_reports]
    med_shots = [v["shots"]["median_shot_s"] for v in video_reports]

    subj_inks = [v["surface_summary"]["subject_ink_density"] for v in video_reports]
    world_inks = [v["surface_summary"]["world_ink_density"] for v in video_reports]
    ink_ratios = [v["surface_summary"]["subject_to_world_ink_ratio"] for v in video_reports]
    ink_pxs = [v["surface_summary"]["estimated_ink_px_1080w"] for v in video_reports]
    grains = [v["surface_summary"]["grain_sigma_median"] for v in video_reports]
    grain_ratios = [v["surface_summary"]["grain_ratio_max_min"] for v in video_reports]
    dof_ratios = [v["surface_summary"]["dof_center_to_edge_ratio"] for v in video_reports]
    vigs = [v["surface_summary"]["vignette_corner_to_center"] for v in video_reports]

    cap_detected_votes = sum(1 for v in video_reports if v["caption_band"]["caption_detected"])
    cap_ys = [v["caption_band"]["caption_y_percent"] for v in video_reports if v["caption_band"]["caption_detected"]]
    top_hud_votes = sum(1 for v in video_reports if v["caption_band"]["top_hud_detected"])

    lufs_list = [v["audio"]["integrated_lufs"] for v in video_reports if v["audio"]["integrated_lufs"] is not None]
    lra_list = [v["audio"]["lra_lu"] for v in video_reports if v["audio"]["lra_lu"] is not None]
    sfx_list = [v["audio"]["sfx_transient_hits_per_s"] for v in video_reports if v["audio"]["has_audio"]]
    mute_list = [v["audio"]["mute_windows_02_06s"] for v in video_reports if v["audio"]["has_audio"]]

    # Classify ink split automatically
    med_subj_ink = _med(subj_inks)
    med_world_ink = _med(world_inks)
    med_ink_ratio = _med(ink_ratios)
    if med_subj_ink < 0.008 and med_world_ink < 0.008:
        ink_split_guess = "none"
    elif med_ink_ratio >= 1.6 and med_world_ink < 0.025:
        ink_split_guess = "subject-only"
    elif med_ink_ratio >= 1.25:
        ink_split_guess = "selective-prop"
    else:
        ink_split_guess = "full-ink"

    # Classify grain mode
    med_grain = _med(grains)
    med_grain_ratio = _med(grain_ratios)
    if med_grain < 0.004:
        grain_mode_guess = "none"
    elif med_grain_ratio >= 1.85:
        grain_mode_guess = "flashback-only"
    elif med_grain >= 0.014:
        grain_mode_guess = "heavy-grain"
    else:
        grain_mode_guess = "subtle-global"

    # Cohesion score (0-100) + outlier warnings
    warnings: list[str] = []
    penalties = 0.0
    if len(video_reports) < 3:
        warnings.append(
            f"Only {len(video_reports)} video(s) supplied. Use 3–7 videos (sweet spot: 5) for reliable invariant separation."
        )
    if aspect_agreement < 1.0:
        penalties += (1.0 - aspect_agreement) * 35.0
        warnings.append(f"Mixed aspect ratios detected: {aspects}. Dominant is {dominant_aspect}.")

    luma_iqr = _iqr(luma_p50s)
    sat_iqr = _iqr(sats)
    cpm_iqr = _iqr(cpm_list)
    if luma_iqr > 0.22:
        penalties += min(25.0, (luma_iqr - 0.22) * 80.0)
        warnings.append(f"High cross-video brightness variance (luma p50 IQR={luma_iqr:.2f}).")
    if sat_iqr > 0.22:
        penalties += min(20.0, (sat_iqr - 0.22) * 70.0)
        warnings.append(f"High cross-video saturation variance (sat IQR={sat_iqr:.2f}).")
    if cpm_iqr > 20.0:
        penalties += min(15.0, (cpm_iqr - 20.0) * 0.5)
        warnings.append(f"Wide pacing spread across videos (cuts/min IQR={cpm_iqr:.1f}).")

    # Flag individual visual outliers (z-distance from median in [luma, sat, cpm])
    outliers: list[str] = []
    if len(video_reports) >= 3:
        med_l, med_s = _med(luma_p50s), _med(sats)
        for v in video_reports:
            dl = abs(v["color_summary"]["luma_p50"] - med_l)
            ds = abs(v["color_summary"]["sat_p50"] - med_s)
            if dl > 0.28 or ds > 0.28 or v["meta"]["aspect_label"] != dominant_aspect:
                outliers.append(v["meta"]["file"])
        if outliers:
            warnings.append(f"Potential style outlier video(s): {', '.join(outliers)}")

    cohesion_score = round(max(0.0, min(100.0, 100.0 - penalties)), 1)

    med_sh_hue = circular_mean_hue_deg(np.array(sh_hues), np.array(sh_sats))
    med_hi_hue = circular_mean_hue_deg(np.array(hi_hues), np.array(hi_sats))
    med_sh_sat = _med(sh_sats)
    med_hi_sat = _med(hi_sats)

    med_cpm = _med(cpm_list)
    if med_cpm < 8.0:
        cam_grammar = "glider"
    elif med_cpm < 22.0:
        cam_grammar = "whip-hybrid"
    else:
        cam_grammar = "fast-cut"

    invariants = {
        "format": {
            "dominant_aspect": dominant_aspect,
            "recommended_width": int(round(_med([float(x) for x in widths]))),
            "recommended_height": int(round(_med([float(x) for x in heights]))),
            "container_fps": round(_med(fps_list), 2),
            "effective_fps": round(_med(eff_fps_list), 2),
            "stepped_animation_detected": stepped_votes >= max(1, math.ceil(len(video_reports) * 0.6)),
            "median_duration_s": _med([v["meta"]["duration_s"] for v in video_reports]),
        },
        "luma": {
            "p5": _med(luma_p5s),
            "p50": _med(luma_p50s),
            "p95": _med(luma_p95s),
            "sat_p50": _med(sats),
            "colorfulness": _med(colorfulness),
        },
        "shadow_highlight_split": {
            "shadow_hue_deg": med_sh_hue,
            "shadow_sat": med_sh_sat,
            "shadow_temp": hue_to_temperature_label(med_sh_hue, med_sh_sat),
            "highlight_hue_deg": med_hi_hue,
            "highlight_sat": med_hi_sat,
            "highlight_temp": hue_to_temperature_label(med_hi_hue, med_hi_sat),
        },
        "ink_analysis": {
            "ink_split_guess": ink_split_guess,
            "subject_ink_density": med_subj_ink,
            "world_ink_density": med_world_ink,
            "subject_to_world_ink_ratio": med_ink_ratio,
            "estimated_ink_px_1080w": _med(ink_pxs),
        },
        "grain_and_optics": {
            "grain_mode_guess": grain_mode_guess,
            "grain_sigma_median": med_grain,
            "grain_ratio_max_min": med_grain_ratio,
            "dof_center_to_edge_ratio": _med(dof_ratios),
            "shallow_dof_likely": _med(dof_ratios) >= 1.65,
            "vignette_corner_to_center": _med(vigs),
        },
        "pacing": {
            "cuts_per_min": med_cpm,
            "hook_cuts_0_5s": _med([float(x) for x in hook_cuts]),
            "median_shot_s": _med(med_shots),
            "camera_grammar_guess": cam_grammar,
        },
        "camera_kinetics": {
            "median_pan_pct_per_s": _med([v["camera_kinetics"]["median_pan_pct_per_s"] for v in video_reports]),
            "p90_pan_pct_per_s": _med([v["camera_kinetics"]["p90_pan_pct_per_s"] for v in video_reports]),
            "static_pct": _med([v["camera_kinetics"]["static_pct"] for v in video_reports]),
            "creeping_drift_pct": _med([v["camera_kinetics"]["creeping_drift_pct"] for v in video_reports]),
            "smooth_glide_pct": _med([v["camera_kinetics"]["smooth_glide_pct"] for v in video_reports]),
            "whip_pan_pct": _med([v["camera_kinetics"]["whip_pan_pct"] for v in video_reports]),
            "flash_transitions_per_video": _med([float(v["camera_kinetics"]["flash_transition_count"]) for v in video_reports]),
        },
        "caption_band": {
            "captions_likely": cap_detected_votes >= max(1, math.ceil(len(video_reports) * 0.5)),
            "caption_y_percent": _med(cap_ys) if cap_ys else 69.5,
            "videos_with_captions": cap_detected_votes,
            "top_hud_likely": top_hud_votes >= max(1, math.ceil(len(video_reports) * 0.5)),
        },
        "audio": {
            "has_audio_videos": len(lufs_list),
            "integrated_lufs": _med(lufs_list) if lufs_list else None,
            "lra_lu": _med(lra_list) if lra_list else None,
            "sfx_transient_hits_per_s": _med(sfx_list) if sfx_list else 0.0,
            "punchline_mute_windows_per_video": _med([float(x) for x in mute_list]) if mute_list else 0.0,
            "recommended_profile": (
                "silent" if not lufs_list else
                ("mobile-hot" if _med(lufs_list) >= -12.3 else "broadcast")
            ),
        },
    }

    cohesion = {
        "video_count": len(video_reports),
        "cohesion_score": cohesion_score,
        "aspect_agreement": round(aspect_agreement, 3),
        "outlier_videos": outliers,
        "warnings": warnings,
    }
    return invariants, cohesion


# ---------------------------------------------------------------------------
# Visual Inspection Sheet Generators (for Brain B Multimodal Audit)
# ---------------------------------------------------------------------------

def _fit_tile(rgb_u8: np.ndarray, tile_w: int, tile_h: int) -> Any:
    im = Image.fromarray(rgb_u8)
    im.thumbnail((tile_w, tile_h), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (tile_w, tile_h), (18, 20, 26))
    ox = (tile_w - im.width) // 2
    oy = (tile_h - im.height) // 2
    canvas.paste(im, (ox, oy))
    return canvas


def build_cross_video_overview(
    video_reports: list[dict[str, Any]],
    overview_thumbs: dict[str, list[tuple[float, np.ndarray]]],
    out_path: Path,
) -> None:
    cols = 6
    rows = len(video_reports)
    tw, th = 220, 260
    header_h = 42
    row_lbl_h = 26
    pad = 8
    canvas_w = pad + cols * (tw + pad)
    canvas_h = header_h + rows * (th + row_lbl_h + pad) + pad
    sheet = Image.new("RGB", (canvas_w, canvas_h), (12, 14, 18))
    draw = ImageDraw.Draw(sheet)
    draw.text((12, 12), f"X-Ray Cross-Video Overview ({rows} videos | 6 timestamps per video)", fill=(240, 245, 255))

    for r_i, v in enumerate(video_reports):
        y0 = header_h + r_i * (th + row_lbl_h + pad)
        fname = v["meta"]["file"]
        label = (
            f"{fname} | {v['meta']['width']}x{v['meta']['height']} ({v['meta']['aspect_label']}) "
            f"| {v['shots']['cuts_per_min']} cuts/m | p5={v['color_summary']['luma_p5']:.2f} "
            f"p50={v['color_summary']['luma_p50']:.2f} p95={v['color_summary']['luma_p95']:.2f} "
            f"| LUFS={v['audio']['integrated_lufs']}"
        )
        draw.text((12, y0 + 4), label[:145], fill=(140, 215, 245))
        thumbs = overview_thumbs.get(fname, [])
        for c_i, (ts, arr) in enumerate(thumbs[:cols]):
            x0 = pad + c_i * (tw + pad)
            tile = _fit_tile(arr, tw, th)
            sheet.paste(tile, (x0, y0 + row_lbl_h))
            draw.rectangle([x0, y0 + row_lbl_h, x0 + 58, y0 + row_lbl_h + 18], fill=(0, 0, 0))
            draw.text((x0 + 4, y0 + row_lbl_h + 3), f"{ts:.1f}s", fill=(255, 255, 255))
    sheet.save(out_path, optimize=True)


def build_mood_clusters_sheet(
    clusters: list[dict[str, Any]],
    frame_records: list[dict[str, Any]],
    out_path: Path,
) -> None:
    if not clusters:
        return
    rows = len(clusters)
    tw, th = 220, 260
    swatch_w = 240
    header_h = 42
    row_lbl_h = 26
    pad = 10
    canvas_w = pad + 3 * (tw + pad) + swatch_w + pad
    canvas_h = header_h + rows * (th + row_lbl_h + pad) + pad
    sheet = Image.new("RGB", (canvas_w, canvas_h), (12, 14, 18))
    draw = ImageDraw.Draw(sheet)
    draw.text((12, 12), f"X-Ray Discovered Lighting Moods ({rows} clusters across all videos)", fill=(240, 245, 255))

    for r_i, cl in enumerate(clusters):
        y0 = header_h + r_i * (th + row_lbl_h + pad)
        lbl = (
            f"{cl['mood_key']} ({cl['suggested_id']}) | share={cl['share_pct']}% | "
            f"luma p5={cl['luma_p5']:.2f} p50={cl['luma_p50']:.2f} p95={cl['luma_p95']:.2f} | "
            f"sat={cl['sat_p50']:.2f} | shadow={cl['shadow_temp']} ({cl['shadow_hex']}) | hi={cl['highlight_temp']}"
        )
        draw.text((12, y0 + 4), lbl[:140], fill=(255, 220, 140))

        for c_i, rec_idx in enumerate(cl["rep_indices"][:3]):
            x0 = pad + c_i * (tw + pad)
            rec = frame_records[rec_idx]
            tile = _fit_tile(rec["rgb"], tw, th)
            sheet.paste(tile, (x0, y0 + row_lbl_h))
            draw.rectangle([x0, y0 + row_lbl_h, x0 + 135, y0 + row_lbl_h + 18], fill=(0, 0, 0))
            draw.text((x0 + 4, y0 + row_lbl_h + 3), f"{rec['video'][:14]} @{rec['timestamp_s']:.1f}s", fill=(255, 255, 255))

        # Swatch palette column
        sx = pad + 3 * (tw + pad)
        sy = y0 + row_lbl_h
        swatches = [
            ("Sky Zenith", cl["sky_zenith_rgb"], cl["sky_zenith_hex"]),
            ("Sky Horizon", cl["sky_horizon_rgb"], cl["sky_horizon_hex"]),
            ("Highlight", cl["highlight_rgb"], cl["highlight_hex"]),
            ("Midtone", cl["midtone_rgb"], cl["midtone_hex"]),
            ("Shadow Fill", cl["shadow_rgb"], cl["shadow_hex"]),
        ]
        sh_h = th // len(swatches)
        for s_i, (sname, rgb01, hx) in enumerate(swatches):
            rgb255 = tuple(int(round(max(0.0, min(1.0, c)) * 255)) for c in rgb01)
            by0 = sy + s_i * sh_h
            draw.rectangle([sx, by0, sx + swatch_w, by0 + sh_h - 4], fill=rgb255)
            luma_sw = 0.2126 * rgb01[0] + 0.7152 * rgb01[1] + 0.0722 * rgb01[2]
            fg = (12, 12, 16) if luma_sw > 0.55 else (245, 248, 255)
            draw.text((sx + 8, by0 + 14), f"{sname}: {hx}", fill=fg)

    sheet.save(out_path, optimize=True)


def build_detail_crops_sheet(
    hero_frames: list[tuple[str, float, np.ndarray]],
    caption_y_percent: float,
    out_path: Path,
) -> None:
    """Create 1:1 native-resolution crops of center subject/edges, caption strip, and shadow patch."""
    if not hero_frames:
        return
    rows = min(5, len(hero_frames))
    cw, ch = 300, 220
    header_h = 42
    row_lbl_h = 24
    pad = 10
    canvas_w = pad + 3 * (cw + pad)
    canvas_h = header_h + rows * (ch + row_lbl_h + pad) + pad
    sheet = Image.new("RGB", (canvas_w, canvas_h), (12, 14, 18))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (12, 12),
        f"X-Ray 1:1 Detail Crops - Col 1: Center Subject/Ink | Col 2: Caption Band (y={caption_y_percent:.1f}%) | Col 3: World/BG",
        fill=(240, 245, 255),
    )

    def _crop_native(arr: np.ndarray, cx_frac: float, cy_frac: float, tw: int, th: int) -> Any:
        H, W = arr.shape[:2]
        x0 = max(0, min(W - tw, int(W * cx_frac - tw / 2)))
        y0 = max(0, min(H - th, int(H * cy_frac - th / 2)))
        crop = arr[y0 : min(H, y0 + th), x0 : min(W, x0 + tw)]
        im = Image.fromarray(crop)
        if im.size != (tw, th):
            canvas = Image.new("RGB", (tw, th), (18, 20, 26))
            canvas.paste(im, (0, 0))
            return canvas
        return im

    for r_i, (fname, ts, arr) in enumerate(hero_frames[:rows]):
        y0 = header_h + r_i * (ch + row_lbl_h + pad)
        draw.text((12, y0 + 4), f"{fname} @{ts:.1f}s (native {arr.shape[1]}x{arr.shape[0]})", fill=(150, 235, 190))
        c1 = _crop_native(arr, 0.50, 0.44, cw, ch)
        c2 = _crop_native(arr, 0.50, caption_y_percent / 100.0, cw, ch)
        c3 = _crop_native(arr, 0.22, 0.22, cw, ch)
        for ci, crop_im in enumerate((c1, c2, c3)):
            sheet.paste(crop_im, (pad + ci * (cw + pad), y0 + row_lbl_h))

    sheet.save(out_path, optimize=True)


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------

def scan_videos(
    video_paths: list[Path],
    out_dir: Path,
    sample_fps: float = 1.0,
    moods_arg: str = "auto",
    scdet_threshold: float = 12.0,
) -> dict[str, Any]:
    _ensure_deps()
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_dir = out_dir / "visuals"
    vis_dir.mkdir(parents=True, exist_ok=True)

    video_reports: list[dict[str, Any]] = []
    all_frame_records: list[dict[str, Any]] = []
    overview_thumbs: dict[str, list[tuple[float, np.ndarray]]] = {}
    hero_fullres_list: list[tuple[str, float, np.ndarray]] = []

    for vpath in video_paths:
        print(f"[xray] Scanning {vpath.name} ...", flush=True)
        meta = probe_video(vpath)
        shots = detect_shots(vpath, meta["duration_s"], scdet_threshold=scdet_threshold)
        eff_fps = measure_effective_fps(vpath, meta)
        kinetics = measure_camera_kinetics(vpath, meta)
        audio = analyze_audio(vpath, meta)

        # Sampled frames at ~1 fps (max 75 frames per video)
        dur = max(0.5, meta["duration_s"])
        eff_sample_fps = min(sample_fps, 75.0 / dur)
        sampled = extract_rgb_stream(
            vpath, meta["width"], meta["height"], target_w=360,
            vf_prefix=f"fps={eff_sample_fps:.4f}", max_frames=75,
        )
        cap_band = detect_caption_and_hud_bands(sampled)

        frame_colors: list[dict[str, Any]] = []
        for idx in range(sampled.shape[0]):
            ts = round((idx + 0.5) / max(eff_sample_fps, 1e-4), 2)
            col = analyze_frame_color(sampled[idx])
            frame_colors.append(col)
            all_frame_records.append({
                "video": meta["file"],
                "video_path": str(vpath),
                "timestamp_s": ts,
                "color": col,
                "rgb": sampled[idx],
            })

        # Pick 6 evenly spaced thumbnails for cross-video overview
        thumbs: list[tuple[float, np.ndarray]] = []
        if sampled.shape[0] > 0:
            for frac in (0.04, 0.18, 0.36, 0.54, 0.74, 0.90):
                fi = min(sampled.shape[0] - 1, max(0, int(round(frac * (sampled.shape[0] - 1)))))
                ts = round((fi + 0.5) / max(eff_sample_fps, 1e-4), 2)
                thumbs.append((ts, sampled[fi]))
        overview_thumbs[meta["file"]] = thumbs

        # Pull up to 5 full-res shot midpoints for accurate ink/grain/DOF measurement
        mids = shots["shot_midpoints_s"]
        if len(mids) > 5:
            pick = np.linspace(0, len(mids) - 1, 5, dtype=int)
            mids = [mids[int(p)] for p in pick]
        surf_metrics: list[dict[str, Any]] = []
        best_hero: tuple[float, np.ndarray] | None = None
        for t_mid in mids:
            full_arr = extract_single_frame_fullres(vpath, t_mid, max_w=1080)
            if full_arr is not None:
                sm = analyze_surface_and_ink(full_arr)
                surf_metrics.append(sm)
                if best_hero is None or sm["edge_density"] > 0.04:
                    best_hero = (t_mid, full_arr)
        if best_hero is not None:
            hero_fullres_list.append((meta["file"], best_hero[0], best_hero[1]))

        # Summarize video color & surface
        if frame_colors:
            color_summary = {
                "luma_p5": round(float(np.median([c["luma_p5"] for c in frame_colors])), 4),
                "luma_p50": round(float(np.median([c["luma_p50"] for c in frame_colors])), 4),
                "luma_p95": round(float(np.median([c["luma_p95"] for c in frame_colors])), 4),
                "sat_p50": round(float(np.median([c["sat_p50"] for c in frame_colors])), 4),
                "colorfulness": round(float(np.median([c["colorfulness"] for c in frame_colors])), 2),
                "shadow_hue_deg": circular_mean_hue_deg(
                    np.array([c["shadow_hue_deg"] for c in frame_colors]),
                    np.array([c["shadow_sat"] for c in frame_colors]),
                ),
                "shadow_sat": round(float(np.median([c["shadow_sat"] for c in frame_colors])), 4),
                "highlight_hue_deg": circular_mean_hue_deg(
                    np.array([c["highlight_hue_deg"] for c in frame_colors]),
                    np.array([c["highlight_sat"] for c in frame_colors]),
                ),
                "highlight_sat": round(float(np.median([c["highlight_sat"] for c in frame_colors])), 4),
            }
        else:
            color_summary = {
                "luma_p5": 0.1, "luma_p50": 0.45, "luma_p95": 0.85,
                "sat_p50": 0.3, "colorfulness": 35.0,
                "shadow_hue_deg": 220.0, "shadow_sat": 0.25,
                "highlight_hue_deg": 40.0, "highlight_sat": 0.2,
            }

        if surf_metrics:
            g_vals = [s["grain_sigma"] for s in surf_metrics]
            g_med = float(np.median(g_vals))
            g_ratio = float(np.max(g_vals) / max(float(np.min(g_vals)), 1e-5)) if len(g_vals) > 1 else 1.0
            surface_summary = {
                "edge_density": round(float(np.median([s["edge_density"] for s in surf_metrics])), 4),
                "subject_ink_density": round(float(np.median([s["subject_ink_density"] for s in surf_metrics])), 4),
                "world_ink_density": round(float(np.median([s["world_ink_density"] for s in surf_metrics])), 4),
                "subject_to_world_ink_ratio": round(float(np.median([s["subject_to_world_ink_ratio"] for s in surf_metrics])), 2),
                "estimated_ink_px_1080w": round(float(np.median([s["estimated_ink_px_1080w"] for s in surf_metrics])), 1),
                "grain_sigma_median": round(g_med, 5),
                "grain_ratio_max_min": round(min(10.0, g_ratio), 2),
                "dof_center_to_edge_ratio": round(float(np.median([s["dof_center_to_edge_ratio"] for s in surf_metrics])), 2),
                "vignette_corner_to_center": round(float(np.median([s["vignette_corner_to_center"] for s in surf_metrics])), 3),
            }
        else:
            surface_summary = {
                "edge_density": 0.05, "subject_ink_density": 0.01, "world_ink_density": 0.01,
                "subject_to_world_ink_ratio": 1.0, "estimated_ink_px_1080w": 0.0,
                "grain_sigma_median": 0.002, "grain_ratio_max_min": 1.0,
                "dof_center_to_edge_ratio": 1.0, "vignette_corner_to_center": 0.9,
            }

        video_reports.append({
            "meta": meta,
            "shots": shots,
            "effective_fps": eff_fps,
            "color_summary": color_summary,
            "surface_summary": surface_summary,
            "camera_kinetics": kinetics,
            "caption_band": cap_band,
            "audio": audio,
        })

    # Multi-mood clustering across all sampled frames
    mood_clusters = cluster_moods(all_frame_records, moods_arg=moods_arg)
    invariants, cohesion = aggregate_invariants(video_reports)

    # Save representative full-res PNG per discovered mood (for xray_compare.py!)
    for cl in mood_clusters:
        rep_rec = all_frame_records[cl["rep_indices"][0]]
        rep_full = extract_single_frame_fullres(Path(rep_rec["video_path"]), rep_rec["timestamp_s"], max_w=1080)
        rep_out = vis_dir / f"{cl['mood_key']}_rep.png"
        if rep_full is not None:
            Image.fromarray(rep_full).save(rep_out, optimize=True)
        else:
            Image.fromarray(rep_rec["rgb"]).save(rep_out, optimize=True)
        cl["rep_image"] = str(rep_out)

    # Build visual inspection sheets for Brain B
    overview_path = vis_dir / "cross_video_overview.png"
    moods_sheet_path = vis_dir / "mood_clusters_sheet.png"
    crops_path = vis_dir / "detail_crops_sheet.png"

    build_cross_video_overview(video_reports, overview_thumbs, overview_path)
    build_mood_clusters_sheet(mood_clusters, all_frame_records, moods_sheet_path)
    build_detail_crops_sheet(hero_fullres_list, invariants["caption_band"]["caption_y_percent"], crops_path)

    # Strip internal index arrays before serializing JSON
    clean_clusters = [{k: v for k, v in cl.items() if k != "rep_indices"} for cl in mood_clusters]

    report = {
        "schema_version": "1.0",
        "cohesion": cohesion,
        "invariants": invariants,
        "mood_clusters": clean_clusters,
        "visual_sheets": {
            "cross_video_overview": str(overview_path),
            "mood_clusters_sheet": str(moods_sheet_path),
            "detail_crops_sheet": str(crops_path),
        },
        "videos": video_reports,
    }

    out_json = out_dir / "forensics.json"
    out_json.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(
        f"[xray] Done! Analyzed {len(video_reports)} video(s) | "
        f"Cohesion: {cohesion['cohesion_score']}/100 | "
        f"Moods discovered: {len(clean_clusters)} | "
        f"Output: {out_json}"
    )
    if cohesion["warnings"]:
        for w in cohesion["warnings"]:
            print(f"[xray] WARN: {w}")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="X-Ray Multi-Video Forensic Visual, Motion & Audio Scanner (Brain A)."
    )
    parser.add_argument(
        "--inputs", nargs="+", required=True,
        help="One or more reference video files or a folder containing 3–7 reference videos.",
    )
    parser.add_argument(
        "--out-dir", required=True,
        help="Output directory for forensics.json and visuals/*.png inspection sheets.",
    )
    parser.add_argument(
        "--sample-fps", type=float, default=1.0,
        help="Frame sampling rate for color/mood/caption profiling (default: 1.0 fps).",
    )
    parser.add_argument(
        "--moods", default="auto",
        help="Number of lighting mood clusters to discover ('auto' or integer 1–6).",
    )
    parser.add_argument(
        "--scdet-threshold", type=float, default=12.0,
        help="FFmpeg scdet shot-cut sensitivity threshold (default: 12.0; lower = more sensitive).",
    )
    args = parser.parse_args(argv)

    videos = discover_videos(args.inputs)
    if not videos:
        print("ERROR: No supported video files found in --inputs.", file=sys.stderr)
        return 1

    scan_videos(
        video_paths=videos,
        out_dir=Path(args.out_dir),
        sample_fps=args.sample_fps,
        moods_arg=args.moods,
        scdet_threshold=args.scdet_threshold,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
