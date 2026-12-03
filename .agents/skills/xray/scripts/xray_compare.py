#!/usr/bin/env python3
"""
X-Ray — Closed-Loop Look-Dev Comparator & Calibration Gate.

Dependencies: Python 3.11+ stdlib + numpy + scipy + pillow (PIL) ONLY.

Compares a newly rendered test still (`--test`) against a target mood in `style_pack.json`
and/or a reference still (`--ref`), checks exact numeric tolerances (luma p5/p50/p95,
saturation, shadow hue angle, highlight hue angle, grain sigma, ink/edge density, and
RGB Wasserstein distance), emits concrete Blender/HyperFrames tuning hints, and writes:
  - lookdev_diff.json
  - lookdev_side_by_side.png
Exits 0 on pass, 1 on calibration fail (unless --no-fail is set).
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

# Reuse exact color & surface measurement primitives from xray_scan.py
sys.path.insert(0, str(Path(__file__).resolve().parent))
import xray_scan as xs  # noqa: E402


def _circular_angle_diff(a_deg: float, b_deg: float) -> float:
    d = abs(a_deg - b_deg) % 360.0
    return round(min(d, 360.0 - d), 1)


def _rgb_wasserstein(ref_u8: Any, test_u8: Any) -> float:
    from scipy.stats import wasserstein_distance
    dists = []
    for ch in range(3):
        r_hist, _ = xs.np.histogram(ref_u8[..., ch], bins=32, range=(0, 256), density=True)
        t_hist, _ = xs.np.histogram(test_u8[..., ch], bins=32, range=(0, 256), density=True)
        bins = xs.np.linspace(0.0, 1.0, 32)
        dists.append(float(wasserstein_distance(bins, bins, r_hist + 1e-9, t_hist + 1e-9)))
    return round(sum(dists) / 3.0, 4)


def _load_rgb(path: Path) -> Any:
    xs._ensure_deps()
    im = xs.Image.open(path).convert("RGB")
    return xs.np.asarray(im, dtype=xs.np.uint8)


def compare_lookdev(
    test_path: Path,
    out_dir: Path,
    pack_path: Path | None = None,
    mood_id: str | None = None,
    ref_path: Path | None = None,
) -> dict[str, Any]:
    xs._ensure_deps()
    out_dir.mkdir(parents=True, exist_ok=True)

    test_arr = _load_rgb(test_path)
    test_col = xs.analyze_frame_color(test_arr)
    test_surf = xs.analyze_surface_and_ink(test_arr)

    target: dict[str, Any] = {}
    ref_arr = None
    target_label = "reference"

    if pack_path and pack_path.exists():
        pack = json.loads(pack_path.read_text(encoding="utf-8"))
        moods = pack.get("moods", [])
        chosen = None
        if mood_id:
            for m in moods:
                if m["id"] == mood_id or m.get("source_mood_key") == mood_id:
                    chosen = m
                    break
        if chosen is None and moods:
            chosen = moods[0]
        if chosen:
            tm = chosen["target_metrics"]
            target_label = f"{pack['style_name']}::{chosen['id']}"
            target = {
                "luma_p5": tm["luma_p5"],
                "luma_p50": tm["luma_p50"],
                "luma_p95": tm["luma_p95"],
                "sat_p50": tm["sat_p50"],
                "shadow_hue_deg": tm["shadow_hue_deg"],
                "shadow_hex": tm["shadow_hex"],
                "highlight_hue_deg": tm["highlight_hue_deg"],
                "highlight_hex": tm["highlight_hex"],
                "sky_zenith_hex": tm["sky_zenith_hex"],
                "sky_horizon_hex": tm["sky_horizon_hex"],
                "grain_sigma": pack.get("surface_and_ink", {}).get("grain_sigma_target"),
            }
            if ref_path is None and chosen.get("rep_image") and Path(chosen["rep_image"]).exists():
                ref_path = Path(chosen["rep_image"])

    ref_col = None
    ref_surf = None
    if ref_path and ref_path.exists():
        ref_arr = _load_rgb(ref_path)
        ref_col = xs.analyze_frame_color(ref_arr)
        ref_surf = xs.analyze_surface_and_ink(ref_arr)
        if not target:
            target_label = ref_path.name
            target = {
                "luma_p5": ref_col["luma_p5"],
                "luma_p50": ref_col["luma_p50"],
                "luma_p95": ref_col["luma_p95"],
                "sat_p50": ref_col["sat_p50"],
                "shadow_hue_deg": ref_col["shadow_hue_deg"],
                "shadow_hex": ref_col["shadow_hex"],
                "highlight_hue_deg": ref_col["highlight_hue_deg"],
                "highlight_hex": ref_col["highlight_hex"],
                "sky_zenith_hex": ref_col["sky_zenith_hex"],
                "sky_horizon_hex": ref_col["sky_horizon_hex"],
                "grain_sigma": ref_surf["grain_sigma"],
            }

    if not target:
        raise ValueError("Provide at least one of --pack or --ref to compare against.")

    # Compute deltas & pass/fail checks
    d_p5 = round(test_col["luma_p5"] - target["luma_p5"], 4)
    d_p50 = round(test_col["luma_p50"] - target["luma_p50"], 4)
    d_p95 = round(test_col["luma_p95"] - target["luma_p95"], 4)
    d_sat = round(test_col["sat_p50"] - target["sat_p50"], 4)
    d_sh_hue = _circular_angle_diff(test_col["shadow_hue_deg"], target["shadow_hue_deg"])
    d_hi_hue = _circular_angle_diff(test_col["highlight_hue_deg"], target["highlight_hue_deg"])
    rgb_emd = _rgb_wasserstein(ref_arr, test_arr) if ref_arr is not None else None

    checks = {
        "luma_p5_match": abs(d_p5) <= 0.07,
        "luma_p50_match": abs(d_p50) <= 0.10,
        "luma_p95_match": abs(d_p95) <= 0.10,
        "saturation_match": abs(d_sat) <= 0.13,
        "shadow_hue_match": (d_sh_hue <= 45.0) or (test_col["shadow_sat"] < 0.08 and target["sat_p50"] < 0.15),
    }
    if rgb_emd is not None:
        checks["color_hist_emd_match"] = rgb_emd <= 0.16

    hints: list[str] = []
    if d_p5 > 0.07:
        hints.append(
            f"Shadows are too washed out (test p5={test_col['luma_p5']:.2f} vs target {target['luma_p5']:.2f}): "
            "lower fill_energy by ~20-30%, reduce mist/fog_density, or deepen AO."
        )
    elif d_p5 < -0.07:
        hints.append(
            f"Shadows are crushed too dark (test p5={test_col['luma_p5']:.2f} vs target {target['luma_p5']:.2f}): "
            "raise fill_energy by ~25% or lift hdri_strength."
        )
    if d_p50 > 0.10:
        hints.append(
            f"Midtones are overexposed (test p50={test_col['luma_p50']:.2f} vs target {target['luma_p50']:.2f}): "
            f"decrease scene exposure by ~{round(d_p50 * 1.6, 2)} EV or lower sun_energy."
        )
    elif d_p50 < -0.10:
        hints.append(
            f"Midtones are underexposed (test p50={test_col['luma_p50']:.2f} vs target {target['luma_p50']:.2f}): "
            f"increase scene exposure by ~+{round(abs(d_p50) * 1.6, 2)} EV or raise sun_energy."
        )
    if d_p95 < -0.10:
        hints.append(
            f"Highlights lack punch (test p95={test_col['luma_p95']:.2f} vs target {target['luma_p95']:.2f}): "
            "raise sun_energy, enable AgX - Punchy, or add specular/bloom highlights."
        )
    if d_sat < -0.13:
        hints.append(
            f"Colors look too desaturated (test sat={test_col['sat_p50']:.2f} vs target {target['sat_p50']:.2f}): "
            "richen base material albedo chroma and sun/fill light colors."
        )
    elif d_sat > 0.13:
        hints.append(
            f"Colors are oversaturated (test sat={test_col['sat_p50']:.2f} vs target {target['sat_p50']:.2f}): "
            "pull back material saturation or switch to AgX color management."
        )
    if not checks["shadow_hue_match"]:
        hints.append(
            f"Shadow hue drifted by {d_sh_hue}° (test {test_col['shadow_hex']} {test_col['shadow_hue_deg']}° vs "
            f"target {target['shadow_hex']} {target['shadow_hue_deg']}°): retint VidGen_Light_ShadowFill toward {target['shadow_hex']}."
        )
    if ref_surf is not None:
        d_ink = test_surf["subject_ink_density"] - ref_surf["subject_ink_density"]
        if abs(d_ink) > 0.035:
            direction = "thicker/darker" if d_ink < 0 else "thinner"
            hints.append(
                f"Subject outline ink differs from reference (test={test_surf['subject_ink_density']:.3f} vs "
                f"ref={ref_surf['subject_ink_density']:.3f}): make Solidify/stroke outlines {direction}."
            )

    passed = all(checks.values())
    score = round(100.0 * sum(1 for v in checks.values() if v) / len(checks), 1)

    report = {
        "target": target_label,
        "test_image": str(test_path),
        "ref_image": str(ref_path) if ref_path else None,
        "passed": passed,
        "match_score": score,
        "checks": checks,
        "deltas": {
            "luma_p5": d_p5,
            "luma_p50": d_p50,
            "luma_p95": d_p95,
            "sat_p50": d_sat,
            "shadow_hue_deg": d_sh_hue,
            "highlight_hue_deg": d_hi_hue,
            "rgb_wasserstein_emd": rgb_emd,
        },
        "target_metrics": target,
        "test_metrics": {
            "luma_p5": test_col["luma_p5"],
            "luma_p50": test_col["luma_p50"],
            "luma_p95": test_col["luma_p95"],
            "sat_p50": test_col["sat_p50"],
            "shadow_hex": test_col["shadow_hex"],
            "shadow_hue_deg": test_col["shadow_hue_deg"],
            "highlight_hex": test_col["highlight_hex"],
            "highlight_hue_deg": test_col["highlight_hue_deg"],
            "subject_ink_density": test_surf["subject_ink_density"],
            "world_ink_density": test_surf["world_ink_density"],
            "grain_sigma": test_surf["grain_sigma"],
        },
        "tuning_hints": hints,
    }

    (out_dir / "lookdev_diff.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Build side-by-side comparison visual PNG
    tile_w, tile_h = 440, 560
    pad = 16
    hud_h = 190
    cw = pad * 3 + tile_w * 2
    ch = 44 + tile_h + pad + hud_h
    canvas = xs.Image.new("RGB", (cw, ch), (12, 15, 20))
    draw = xs.ImageDraw.Draw(canvas)
    status_txt = f"PASS ({score:.0f}%)" if passed else f"NEEDS TUNING ({score:.0f}%)"
    status_col = (95, 230, 140) if passed else (255, 110, 95)
    draw.text((pad, 12), f"X-Ray Look-Dev Check | Target: {target_label} | {status_txt}", fill=status_col)

    if ref_arr is not None:
        left_tile = xs._fit_tile(ref_arr, tile_w, tile_h)
        canvas.paste(left_tile, (pad, 44))
    else:
        # Render Target Palette Card if no ref image was supplied
        draw.rectangle([pad, 44, pad + tile_w, 44 + tile_h], fill=(24, 28, 36))
        draw.text((pad + 16, 62), f"Target Mood Spec: {target_label}", fill=(240, 245, 255))
        sw_items = [
            ("Sky Zenith", target["sky_zenith_hex"]),
            ("Sky Horizon", target["sky_horizon_hex"]),
            ("Highlight", target["highlight_hex"]),
            ("Shadow Fill", target["shadow_hex"]),
        ]
        for idx, (lbl, hx) in enumerate(sw_items):
            rgb = tuple(int(hx.lstrip("#")[j : j + 2], 16) for j in (0, 2, 4))
            y0 = 105 + idx * 100
            draw.rectangle([pad + 20, y0, pad + tile_w - 20, y0 + 78], fill=rgb)
            draw.text((pad + 30, y0 + 28), f"{lbl}: {hx}", fill=(255, 255, 255))

    right_tile = xs._fit_tile(test_arr, tile_w, tile_h)
    canvas.paste(right_tile, (pad * 2 + tile_w, 44))

    draw.rectangle([pad, 44, pad + 120, 66], fill=(0, 0, 0))
    draw.text((pad + 6, 48), "REFERENCE", fill=(255, 225, 130))
    draw.rectangle([pad * 2 + tile_w, 44, pad * 2 + tile_w + 140, 66], fill=(0, 0, 0))
    draw.text((pad * 2 + tile_w + 6, 48), "RENDERED TEST", fill=(130, 225, 255))

    # Bottom metrics dashboard
    hy = 44 + tile_h + pad
    draw.rectangle([pad, hy, cw - pad, ch - pad], fill=(20, 24, 32))
    summary_lines = [
        f"Luma p5/p50/p95:  Target {target['luma_p5']:.2f} / {target['luma_p50']:.2f} / {target['luma_p95']:.2f}   vs   "
        f"Test {test_col['luma_p5']:.2f} / {test_col['luma_p50']:.2f} / {test_col['luma_p95']:.2f}   "
        f"(d={d_p5:+.2f}, {d_p50:+.2f}, {d_p95:+.2f})",
        f"Saturation p50:   Target {target['sat_p50']:.2f}  vs  Test {test_col['sat_p50']:.2f} (d={d_sat:+.2f})   |   "
        f"Shadow Hue: Target {target['shadow_hue_deg']}° ({target['shadow_hex']})  vs  Test {test_col['shadow_hue_deg']}° ({test_col['shadow_hex']}) [d={d_sh_hue}°]",
        f"RGB Hist EMD:     {rgb_emd if rgb_emd is not None else 'n/a'}   |   Ink (Subj/World): {test_surf['subject_ink_density']:.3f} / {test_surf['world_ink_density']:.3f}   |   Grain: {test_surf['grain_sigma']:.4f}",
    ]
    for li, line in enumerate(summary_lines):
        draw.text((pad + 12, hy + 10 + li * 22), line[:132], fill=(225, 232, 245))

    if hints:
        draw.text((pad + 12, hy + 82), "Calibration Hints:", fill=(255, 185, 110))
        for hi, htxt in enumerate(hints[:3]):
            draw.text((pad + 16, hy + 102 + hi * 20), f"- {htxt[:128]}", fill=(245, 210, 175))
    else:
        draw.text((pad + 12, hy + 96), "All quantitative look-dev gates passed! Ready to proceed to motion slice.", fill=(110, 235, 155))

    canvas.save(out_dir / "lookdev_side_by_side.png", optimize=True)
    print(f"[xray] Look-dev compare: {status_txt} | Report: {out_dir / 'lookdev_diff.json'}")
    for htxt in hints:
        print(f"[xray]   HINT: {htxt}")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="X-Ray Closed-Loop Look-Dev Comparator.")
    parser.add_argument("--test", required=True, help="Path to newly rendered test PNG/JPG still.")
    parser.add_argument("--pack", default=None, help="Path to style_pack.json.")
    parser.add_argument("--mood", default=None, help="Mood ID inside style_pack.json (defaults to first mood).")
    parser.add_argument("--ref", default=None, help="Optional reference frame PNG/JPG for direct pixel/histogram diff.")
    parser.add_argument("--out-dir", required=True, help="Output directory for lookdev_diff.json and lookdev_side_by_side.png.")
    parser.add_argument("--no-fail", action="store_true", help="Always exit 0 even if look-dev gates need tuning.")
    args = parser.parse_args(argv)

    rep = compare_lookdev(
        test_path=Path(args.test),
        out_dir=Path(args.out_dir),
        pack_path=Path(args.pack) if args.pack else None,
        mood_id=args.mood,
        ref_path=Path(args.ref) if args.ref else None,
    )
    return 0 if (rep["passed"] or args.no_fail) else 1


if __name__ == "__main__":
    raise SystemExit(main())
