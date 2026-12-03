#!/usr/bin/env python3
"""
X-Ray — Portable Style Pack Synthesizer.

Dependencies: Python 3.11+ stdlib ONLY.

Merges Brain A (`forensics.json` from xray_scan.py) + optional Brain B (`visual_audit.json`)
Into a drop-in Style Pack compatible with VidGen 3D (Blender 4.5 EEVEE + HyperFrames +
Audio Engine + QA Audit):
  - style_pack.json
  - STYLE_DNA.md
  - STORY_GRAMMAR.md
  - moods_generated.py
  - overlay_theme.ts
  - audio_profile.json
  - qa_thresholds.json
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any


def _slugify(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip().lower()).strip("-")
    return s or "custom-style"


def _camel_id(raw: str) -> str:
    parts = re.split(r"[^a-zA-Z0-9]+", raw.strip())
    parts = [p for p in parts if p]
    if not parts:
        return "moodPrimary"
    out = parts[0][0].lower() + parts[0][1:] + "".join(p[:1].upper() + p[1:] for p in parts[1:])
    if out[0].isdigit():
        out = "m" + out
    return out


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(v)))


def _normalize_tint(rgb: list[float], min_floor: float = 0.18) -> tuple[float, float, float]:
    """Scale an RGB triple so its brightest channel is near 1.0 (suitable for Blender light color)."""
    mx = max(rgb[0], rgb[1], rgb[2], 1e-4)
    scaled = [max(min_floor, min(1.0, c / mx)) for c in rgb]
    return (round(scaled[0], 3), round(scaled[1], 3), round(scaled[2], 3))


def _pick_hdri(cluster: dict[str, Any]) -> str | None:
    p50 = float(cluster["luma_p50"])
    sat = float(cluster["sat_p50"])
    hi_temp = cluster.get("highlight_temp", "neutral")
    if p50 < 0.14 and sat >= 0.35:
        return None  # dark neon / hologram blueprint
    if p50 < 0.24:
        return "night_starry"
    if hi_temp in ("warm-amber", "warm-red-rose") and p50 < 0.50:
        return "golden_sunset"
    if sat < 0.18:
        return "overcast_soft"
    return "day_clear"


def synthesize_blender_mood(cluster: dict[str, Any], mood_id: str) -> dict[str, Any]:
    """Map measured cluster color/luma/shadow statistics to calibrated Blender 4.5 EEVEE parameters."""
    p5 = float(cluster["luma_p5"])
    p50 = float(cluster["luma_p50"])
    p95 = float(cluster["luma_p95"])
    sat = float(cluster["sat_p50"])
    bloom = float(cluster.get("bloom_proxy", 0.05))
    hdri = _pick_hdri(cluster)

    sky_z = tuple(round(_clamp(c, 0.002, 1.0), 4) for c in cluster["sky_zenith_rgb"]) + (1.0,)
    sky_h = tuple(round(_clamp(c, 0.004, 1.0), 4) for c in cluster["sky_horizon_rgb"]) + (1.0,)
    sun_color = _normalize_tint(cluster["highlight_rgb"], min_floor=0.35)
    fill_color = _normalize_tint(cluster["shadow_rgb"], min_floor=0.14)

    # Calibrate energies & exposure from measured p50/p5/p95
    if p50 < 0.20:
        hdri_strength = round(_clamp(0.15 + p50 * 1.4, 0.08, 0.50), 2)
        sun_energy = round(_clamp(1.1 + (p95 - p50) * 2.2, 1.0, 2.8), 2)
        fill_energy = round(_clamp(0.65 + p5 * 3.5, 0.55, 1.4), 2)
        exposure = round(_clamp((p50 - 0.16) * 1.2, -0.25, 0.20), 2)
        sun_rot = (60.0, 0.0, 132.0)
        sun_angle = 4.2
        fog_density = 0.015
    elif p50 < 0.44:
        hdri_strength = round(_clamp(0.75 + p50 * 1.1, 0.75, 1.30), 2)
        sun_energy = round(_clamp(2.2 + (p95 - p5) * 3.2, 2.0, 5.2), 2)
        fill_energy = round(_clamp(0.85 + p5 * 3.0, 0.85, 1.55), 2)
        exposure = round(_clamp((p50 - 0.36) * 0.9, -0.15, 0.25), 2)
        sun_rot = (68.0, 8.0, 140.0) if cluster.get("highlight_temp") == "warm-amber" else (52.0, 10.0, -35.0)
        sun_angle = 3.2 if sat >= 0.20 else 8.5
        fog_density = 0.012 if sat >= 0.20 else 0.018
    else:
        hdri_strength = round(_clamp(1.0 + (p50 - 0.4) * 0.8, 1.0, 1.45), 2)
        sun_energy = round(_clamp(3.2 + (p95 - p5) * 2.5, 2.8, 5.4), 2)
        fill_energy = round(_clamp(1.0 + p5 * 2.8, 1.0, 1.65), 2)
        exposure = round(_clamp((p50 - 0.44) * 0.85, 0.0, 0.35), 2)
        sun_rot = (48.0, 10.0, -36.0)
        sun_angle = 2.2
        fog_density = 0.007

    bloom_threshold = round(_clamp(1.25 - bloom * 1.6, 0.65, 1.30), 2)
    bloom_mix = round(_clamp(-0.82 + bloom * 1.1, -0.82, -0.38), 2)
    fog_color = tuple(round(_clamp(c, 0.005, 0.98), 4) for c in cluster["sky_horizon_rgb"])

    return {
        "id": mood_id,
        "hdri": hdri,
        "hdri_strength": hdri_strength,
        "sky_zenith": sky_z,
        "sky_horizon": sky_h,
        "sun_color": sun_color,
        "sun_energy": sun_energy,
        "sun_rot_deg": sun_rot,
        "sun_angle_deg": sun_angle,
        "fill_color": fill_color,
        "fill_energy": fill_energy,
        "exposure": exposure,
        "fog_density": fog_density,
        "fog_color": fog_color,
        "bloom_threshold": bloom_threshold,
        "bloom_mix": bloom_mix,
        "target_metrics": {
            "luma_p5": cluster["luma_p5"],
            "luma_p50": cluster["luma_p50"],
            "luma_p95": cluster["luma_p95"],
            "sat_p50": cluster["sat_p50"],
            "shadow_hex": cluster["shadow_hex"],
            "shadow_hue_deg": cluster["shadow_hue_deg"],
            "highlight_hex": cluster["highlight_hex"],
            "highlight_hue_deg": cluster["highlight_hue_deg"],
            "sky_zenith_hex": cluster["sky_zenith_hex"],
            "sky_horizon_hex": cluster["sky_horizon_hex"],
        },
    }


def merge_defaults(forensics: dict[str, Any], audit: dict[str, Any] | None, style_name: str) -> dict[str, Any]:
    inv = forensics["invariants"]
    aud = audit or {}
    slug = _slugify(style_name or aud.get("style_name") or "custom-style")

    # Resolve mood labels & Blender configs
    mood_labels: dict[str, str] = aud.get("mood_labels", {})
    moods_list: list[dict[str, Any]] = []
    used: set[str] = set()
    for cl in forensics.get("mood_clusters", []):
        raw_id = mood_labels.get(cl["mood_key"]) or cl.get("suggested_id") or cl["mood_key"]
        mid = _camel_id(raw_id)
        base = mid
        n = 2
        while mid in used:
            mid = f"{base}{n}"
            n += 1
        used.add(mid)
        m = synthesize_blender_mood(cl, mid)
        m["share_pct"] = cl.get("share_pct", 0.0)
        m["source_mood_key"] = cl["mood_key"]
        m["rep_image"] = cl.get("rep_image")
        moods_list.append(m)

    if not moods_list:
        moods_list.append({
            "id": "dayPrimary",
            "hdri": "day_clear",
            "hdri_strength": 1.15,
            "sky_zenith": (0.14, 0.42, 0.82, 1.0),
            "sky_horizon": (0.64, 0.74, 0.86, 1.0),
            "sun_color": (1.0, 0.95, 0.86),
            "sun_energy": 4.0,
            "sun_rot_deg": (52.0, 10.0, -35.0),
            "sun_angle_deg": 2.4,
            "fill_color": (0.45, 0.68, 0.98),
            "fill_energy": 1.2,
            "exposure": 0.15,
            "fog_density": 0.008,
            "fog_color": (0.68, 0.78, 0.90),
            "bloom_threshold": 1.15,
            "bloom_mix": -0.75,
            "share_pct": 100.0,
            "target_metrics": {
                "luma_p5": inv["luma"]["p5"],
                "luma_p50": inv["luma"]["p50"],
                "luma_p95": inv["luma"]["p95"],
                "sat_p50": inv["luma"]["sat_p50"],
                "shadow_hex": "#254975",
                "shadow_hue_deg": inv["shadow_highlight_split"]["shadow_hue_deg"],
                "highlight_hex": "#FFF2DC",
                "highlight_hue_deg": inv["shadow_highlight_split"]["highlight_hue_deg"],
                "sky_zenith_hex": "#3A88D2",
                "sky_horizon_hex": "#B7BAD2",
            },
        })

    # Medium & route defaults
    medium = aud.get("medium", "stylized-3d-pbr")
    engine_route = aud.get("engine_route") or (
        "hyperframes-2d" if medium in ("2d-motion-graphics", "whiteboard-sketch")
        else ("hyperframes-2d-pil" if medium == "mixed-collage"
        else ("hybrid-external-plates" if medium == "live-action-hud" else "blender-eevee-hyperframes"))
    )

    surf_aud = aud.get("surface_and_ink", {})
    ink_inv = inv["ink_analysis"]
    grain_inv = inv["grain_and_optics"]
    surface = {
        "ink_split": surf_aud.get("ink_split", ink_inv["ink_split_guess"]),
        "subject_ink_px_1080w": surf_aud.get("subject_ink_px_1080w", ink_inv["estimated_ink_px_1080w"]),
        "prop_ink_px_1080w": surf_aud.get("prop_ink_px_1080w", 0.0),
        "world_ink_px_1080w": surf_aud.get("world_ink_px_1080w", 0.0),
        "ink_hex": surf_aud.get("ink_hex", "#1A0A0F"),
        "shading_model": surf_aud.get("shading_model", "stylized-pbr"),
        "grain_mode": surf_aud.get("grain_mode", grain_inv["grain_mode_guess"]),
        "grain_sigma_target": grain_inv["grain_sigma_median"],
        "bloom_level": surf_aud.get("bloom_level", "moderate"),
        "vignette": surf_aud.get("vignette", "subtle" if grain_inv["vignette_corner_to_center"] < 0.85 else "none"),
        "chromatic_aberration": surf_aud.get("chromatic_aberration", "none"),
    }

    depth_aud = aud.get("depth_and_composition", {})
    depth = {
        "depth_layers": depth_aud.get("depth_layers", 3 if engine_route.startswith("blender") else 2),
        "foreground_bokeh": depth_aud.get("foreground_bokeh", grain_inv["shallow_dof_likely"]),
        "lens_feel": depth_aud.get("lens_feel", "medium-cinematic-35-50mm"),
        "dof_style": depth_aud.get("dof_style", "shallow-hero-sharp-wide" if grain_inv["shallow_dof_likely"] else "deep-sharp"),
        "framing_bias": depth_aud.get("framing_bias", "center-locked-hero"),
        "shot_mix": depth_aud.get("shot_mix", {
            "wide_establishing_pct": 25, "medium_hero_pct": 45,
            "closeup_reaction_pct": 20, "cutaway_diagram_pct": 10,
        }),
    }

    cam_aud = aud.get("camera_and_motion", {})
    pacing_inv = inv["pacing"]
    kin_inv = inv["camera_kinetics"]
    fmt_inv = inv["format"]
    camera = {
        "camera_grammar": cam_aud.get("camera_grammar", pacing_inv["camera_grammar_guess"]),
        "cuts_per_min": pacing_inv["cuts_per_min"],
        "hook_cuts_0_5s": pacing_inv["hook_cuts_0_5s"],
        "median_shot_s": pacing_inv["median_shot_s"],
        "static_hold_policy": cam_aud.get(
            "static_hold_policy",
            "static-locked" if kin_inv["static_pct"] > 70 else "continuous-creeping-push-in",
        ),
        "easing_feel": cam_aud.get("easing_feel", "snappy-spring-overshoot"),
        "stepped_animation_fps": cam_aud.get(
            "stepped_animation_fps",
            round(fmt_inv["effective_fps"]) if fmt_inv["stepped_animation_detected"] else None,
        ),
        "transitions": cam_aud.get("transitions", ["hard-cut", "whip-pan-blur", "white-flash-4f"]),
        "kinetics_measured": kin_inv,
    }

    typo_aud = aud.get("typography_and_hud", {})
    cap_inv = inv["caption_band"]
    typography = {
        "captions_enabled": typo_aud.get("captions_enabled", cap_inv["captions_likely"]),
        "caption_y_percent": round(float(typo_aud.get("caption_y_percent", cap_inv["caption_y_percent"])), 1),
        "font_family": typo_aud.get("font_family", "Montserrat"),
        "font_weight": int(typo_aud.get("font_weight", 900)),
        "font_fallback_stack": typo_aud.get("font_fallback_stack", "'Montserrat', 'Poppins', 'Arial Black', sans-serif"),
        "casing": typo_aud.get("casing", "sentence"),
        "words_per_chunk": typo_aud.get("words_per_chunk", [1, 3]),
        "fill_hex": typo_aud.get("fill_hex", "#FFFFFF"),
        "stroke_hex": typo_aud.get("stroke_hex", "#000000"),
        "stroke_px_1080w": int(typo_aud.get("stroke_px_1080w", 8)),
        "shadow_css": typo_aud.get("shadow_css", "0 4px 14px rgba(0,0,0,0.65)"),
        "box_bg_hex": typo_aud.get("box_bg_hex", None),
        "highlight_hex": typo_aud.get("highlight_hex", None),
        "caption_animation": typo_aud.get("caption_animation", "pop"),
        "top_hud_enabled": cap_inv["top_hud_likely"] or bool(typo_aud.get("hud_elements")),
        "hud_elements": typo_aud.get("hud_elements", ["dark-glass-status-pill"] if cap_inv["top_hud_likely"] else []),
        "hud_accent_hex": typo_aud.get("hud_accent_hex", "#5EBACC"),
    }

    aud_inv = inv["audio"]
    audio_profile = {
        "profile": aud_inv["recommended_profile"],
        "target_lufs": aud_inv["integrated_lufs"] if aud_inv["integrated_lufs"] is not None else -14.0,
        "target_lra_lu": aud_inv["lra_lu"] if aud_inv["lra_lu"] is not None else 2.5,
        "true_peak_dbtp": -1.0,
        "sfx_hits_per_sec_target": aud_inv["sfx_transient_hits_per_s"],
        "pre_punchline_mute_s": 0.30 if aud_inv["punchline_mute_windows_per_video"] >= 1 else 0.0,
        "underscore_duck_db": -12.0,
    }

    # Build calibrated QA thresholds centered on extracted invariants
    p5 = inv["luma"]["p5"]
    p50 = inv["luma"]["p50"]
    p95 = inv["luma"]["p95"]
    qa_thresholds = {
        "style_name": slug,
        "aspect_label": fmt_inv["dominant_aspect"],
        "target_width": fmt_inv["recommended_width"],
        "target_height": fmt_inv["recommended_height"],
        "target_fps": round(fmt_inv["container_fps"] or 30.0, 2),
        "luma_p5_min": round(max(0.01, p5 - 0.06), 3),
        "luma_p5_max": round(min(0.45, p5 + 0.08), 3),
        "luma_p50_min": round(max(0.05, p50 - 0.12), 3),
        "luma_p50_max": round(min(0.88, p50 + 0.12), 3),
        "luma_p95_min": round(max(0.45, p95 - 0.12), 3),
        "luma_p95_max": round(min(0.99, p95 + 0.08), 3),
        "sat_p50_tolerance": 0.12,
        "shadow_hue_tolerance_deg": 38.0,
        "caption_y_percent_target": typography["caption_y_percent"],
        "caption_y_tolerance_pct": 4.5,
        "audio_lufs_target": audio_profile["target_lufs"],
        "audio_lufs_tolerance_db": 2.0,
        "audio_true_peak_max_dbtp": -0.5,
    }

    return {
        "schema_version": "1.0",
        "style_name": slug,
        "source_summary": aud.get(
            "source_summary",
            f"Reverse-engineered {medium} visual style from {forensics['cohesion']['video_count']} reference video(s) "
            f"(cohesion {forensics['cohesion']['cohesion_score']}/100).",
        ),
        "cohesion": forensics["cohesion"],
        "medium": medium,
        "engine_route": engine_route,
        "fidelity_expectation": aud.get("fidelity_expectation", "native-high"),
        "format": fmt_inv,
        "color_invariants": {
            "luma": inv["luma"],
            "shadow_highlight_split": inv["shadow_highlight_split"],
        },
        "surface_and_ink": surface,
        "depth_and_composition": depth,
        "subjects_and_devices": aud.get("subjects_and_devices", {
            "character_tier": "original-styled-subject",
            "head_to_body_ratio": 0.30,
            "face_style": "clean-expressive",
            "hat_cast_shadows": True,
            "original_archetype_swap": "Design a 100% original character/mascot obeying these geometric & outline rules.",
            "explainer_devices": ["visual-callout", "analogy-cutaway"],
        }),
        "camera_and_motion": camera,
        "typography_and_hud": typography,
        "story_grammar": aud.get("story_grammar", {
            "hook_pattern": f"Visual pattern interrupt in 0–3s ({pacing_inv['hook_cuts_0_5s']} cuts in first 5s)",
            "visual_reset_interval_s": round(max(1.2, min(5.0, pacing_inv["median_shot_s"])), 2),
            "act_structure": [
                "0–3s: Hook & pattern interrupt",
                "3–15s: Setup & stakes",
                "15–40s: Visual escalation & proof",
                "40–55s: Secondary mood climax",
                "55–60s: Payoff & clean ending",
            ],
        }),
        "moods": moods_list,
        "audio_profile": audio_profile,
        "qa_thresholds": qa_thresholds,
        "originality_guardrails": aud.get("originality_guardrails", {
            "do_not_copy": [
                "Reference watermarks, logos, or channel handles",
                "Trademarked character designs or outfits",
                "Reference scripts or copyrighted audio tracks",
            ],
            "must_keep_invariants": [
                f"Surface ink discipline: {surface['ink_split']}",
                f"Shadow/highlight split: {inv['shadow_highlight_split']['shadow_temp']} shadows vs {inv['shadow_highlight_split']['highlight_temp']} highlights",
                f"Pacing grammar: {camera['camera_grammar']} ({pacing_inv['cuts_per_min']} cuts/min)",
            ],
        }),
    }


# ---------------------------------------------------------------------------
# Code & Markdown Generators
# ---------------------------------------------------------------------------

def render_moods_py(pack: dict[str, Any]) -> str:
    default_id = pack["moods"][0]["id"]
    mood_dict_entries: list[str] = []
    for m in pack["moods"]:
        entry = {
            "hdri": m["hdri"],
            "hdri_strength": m["hdri_strength"],
            "sky_zenith": m["sky_zenith"],
            "sky_horizon": m["sky_horizon"],
            "sun_color": m["sun_color"],
            "sun_energy": m["sun_energy"],
            "sun_rot_deg": m["sun_rot_deg"],
            "sun_angle_deg": m["sun_angle_deg"],
            "fill_color": m["fill_color"],
            "fill_energy": m["fill_energy"],
            "exposure": m["exposure"],
            "fog_density": m["fog_density"],
            "fog_color": m["fog_color"],
            "bloom_threshold": m["bloom_threshold"],
            "bloom_mix": m["bloom_mix"],
        }
        lines = [f'    "{m["id"]}": {{']
        for k, v in entry.items():
            lines.append(f'        "{k}": {v!r},')
        lines.append("    },")
        mood_dict_entries.append("\n".join(lines))

    moods_body = "\n".join(mood_dict_entries)
    view_transform = "Standard" if pack["medium"] == "toon-3d" else "AgX"
    view_look = "None" if pack["medium"] == "toon-3d" else "AgX - Punchy"
    w = pack["format"]["recommended_width"] or 720
    h = pack["format"]["recommended_height"] or 1280
    fps = int(round(pack["format"]["container_fps"] or 30))

    return f'''"""
X-Ray Auto-Generated Blender 4.5 EEVEE Lighting Moods — Style: {pack["style_name"]}
Drop-in replacement for `.agents/skills/vidgen-3d-world/templates/blender/moods.py`.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import bpy

STYLE_NAME = {pack["style_name"]!r}
DEFAULT_MOOD_ID = {default_id!r}

MOODS: dict[str, dict[str, Any]] = {{
{moods_body}
}}


def configure_eevee_engine(
    scene: bpy.types.Scene,
    width: int = {w},
    height: int = {h},
    fps: int = {fps},
    samples: int = 24,
    motion_blur: bool = True,
) -> None:
    """Configure Blender 4.2+/4.5 EEVEE Next calibrated to {pack["style_name"]}."""
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE"

    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    eevee = scene.eevee
    if hasattr(eevee, "taa_render_samples"):
        eevee.taa_render_samples = samples
    if hasattr(eevee, "use_raytracing"):
        eevee.use_raytracing = True
    if hasattr(eevee, "use_shadows"):
        eevee.use_shadows = True
    if hasattr(eevee, "use_gtao"):
        eevee.use_gtao = True
    if hasattr(eevee, "gtao_distance"):
        eevee.gtao_distance = 0.65
    if hasattr(eevee, "volumetric_tile_size"):
        eevee.volumetric_tile_size = "8"
    if hasattr(eevee, "volumetric_samples"):
        eevee.volumetric_samples = 32
    if hasattr(eevee, "use_bloom"):
        eevee.use_bloom = True

    scene.render.use_motion_blur = motion_blur
    if motion_blur:
        scene.render.motion_blur_shutter = 0.45

    try:
        scene.view_settings.view_transform = {view_transform!r}
        scene.view_settings.look = {view_look!r}
    except Exception:
        scene.view_settings.view_transform = "Filmic"
        scene.view_settings.look = "Medium High Contrast"


def apply_lighting_mood(
    scene: bpy.types.Scene,
    mood_id: str = DEFAULT_MOOD_ID,
    assets_root: Path | None = None,
    enable_volumetric_fog: bool = True,
) -> dict[str, Any]:
    """Apply an X-Ray extracted lighting mood (HDRI/gradient sky + sun key + shadow fill + mist + bloom)."""
    spec = MOODS.get(mood_id, MOODS[DEFAULT_MOOD_ID])
    scene.view_settings.exposure = spec["exposure"]

    for obj in list(scene.objects):
        if obj.name.startswith("VidGen_Light_"):
            bpy.data.objects.remove(obj, do_unlink=True)

    world = scene.world or bpy.data.worlds.new("XRayWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = spec["hdri_strength"]

    hdri_path: Path | None = None
    if assets_root and spec.get("hdri"):
        for ext in (".hdr", ".exr"):
            cand = assets_root / "hdri" / f"{{spec['hdri']}}{{ext}}"
            if cand.exists():
                hdri_path = cand
                break

    if hdri_path:
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        env_tex = nt.nodes.new("ShaderNodeTexEnvironment")
        env_tex.image = bpy.data.images.load(str(hdri_path), check_existing=True)
        nt.links.new(tex_coord.outputs["Generated"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], env_tex.inputs["Vector"])
        nt.links.new(env_tex.outputs["Color"], bg.inputs["Color"])
    else:
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = spec["sky_horizon"]
        ramp.color_ramp.elements[1].position = 0.45
        ramp.color_ramp.elements[1].color = spec["sky_zenith"]
        nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])

    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    sun_data = bpy.data.lights.new("VidGen_Light_SunKey", type="SUN")
    sun_data.color = spec["sun_color"]
    sun_data.energy = spec["sun_energy"]
    sun_data.angle = math.radians(spec["sun_angle_deg"])
    sun_obj = bpy.data.objects.new("VidGen_Light_SunKey", sun_data)
    sun_obj.rotation_euler = tuple(math.radians(a) for a in spec["sun_rot_deg"])
    scene.collection.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("VidGen_Light_ShadowFill", type="SUN")
    fill_data.color = spec["fill_color"]
    fill_data.energy = spec["fill_energy"]
    fill_data.use_shadow = False
    fill_obj = bpy.data.objects.new("VidGen_Light_ShadowFill", fill_data)
    _, _, rz = spec["sun_rot_deg"]
    fill_obj.rotation_euler = (math.radians(55.0), 0.0, math.radians(rz + 165.0))
    scene.collection.objects.link(fill_obj)

    use_mist = enable_volumetric_fog and spec["fog_density"] > 0
    if use_mist:
        scene.view_layers[0].use_pass_mist = True
        world.mist_settings.use_mist = True
        world.mist_settings.start = 16.0
        world.mist_settings.depth = 75.0
        world.mist_settings.falloff = "QUADRATIC"

    scene.use_nodes = True
    ct = scene.node_tree
    ct.nodes.clear()
    rl = ct.nodes.new("CompositorNodeRLayers")
    img_socket = rl.outputs["Image"]

    if use_mist and "Mist" in rl.outputs:
        fog_strength = min(0.35, spec["fog_density"] * 18.0)
        mul = ct.nodes.new("CompositorNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = fog_strength
        ct.links.new(rl.outputs["Mist"], mul.inputs[0])

        mix_fog = ct.nodes.new("CompositorNodeMixRGB")
        mix_fog.blend_type = "MIX"
        fc = spec["fog_color"]
        lin_fc = tuple((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in fc)
        mix_fog.inputs[2].default_value = (*lin_fc, 1.0)
        ct.links.new(mul.outputs["Value"], mix_fog.inputs["Fac"])
        ct.links.new(img_socket, mix_fog.inputs[1])
        img_socket = mix_fog.outputs["Image"]

    glare = ct.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "MEDIUM"
    if "Threshold" in glare.inputs:
        glare.inputs["Threshold"].default_value = spec["bloom_threshold"]
    elif hasattr(glare, "threshold"):
        glare.threshold = spec["bloom_threshold"]
    if "Mix" in glare.inputs:
        glare.inputs["Mix"].default_value = spec["bloom_mix"]
    elif hasattr(glare, "mix"):
        glare.mix = spec["bloom_mix"]

    comp = ct.nodes.new("CompositorNodeComposite")
    ct.links.new(img_socket, glare.inputs["Image"])
    ct.links.new(glare.outputs["Image"], comp.inputs["Image"])

    return spec
'''


def render_overlay_theme_ts(pack: dict[str, Any]) -> str:
    t = pack["typography_and_hud"]
    c = pack["camera_and_motion"]
    f = pack["format"]
    palettes = {
        m["id"]: {
            "skyZenith": m["target_metrics"]["sky_zenith_hex"],
            "skyHorizon": m["target_metrics"]["sky_horizon_hex"],
            "highlight": m["target_metrics"]["highlight_hex"],
            "shadow": m["target_metrics"]["shadow_hex"],
        }
        for m in pack["moods"]
    }
    theme_obj = {
        "styleName": pack["style_name"],
        "medium": pack["medium"],
        "engineRoute": pack["engine_route"],
        "format": {
            "width": f["recommended_width"] or 720,
            "height": f["recommended_height"] or 1280,
            "fps": round(f["container_fps"] or 30),
            "aspect": f["dominant_aspect"],
        },
        "captions": {
            "enabled": bool(t["captions_enabled"]),
            "yPercent": t["caption_y_percent"],
            "fontFamily": t["font_fallback_stack"],
            "fontWeight": t["font_weight"],
            "casing": t["casing"],
            "wordsPerChunk": t["words_per_chunk"],
            "fillHex": t["fill_hex"],
            "strokeHex": t["stroke_hex"],
            "strokePxAt1080w": t["stroke_px_1080w"],
            "shadowCss": t["shadow_css"],
            "boxBgHex": t["box_bg_hex"],
            "highlightHex": t["highlight_hex"],
            "animation": t["caption_animation"],
        },
        "hud": {
            "topHudEnabled": bool(t["top_hud_enabled"]),
            "elements": t["hud_elements"],
            "accentHex": t["hud_accent_hex"],
            "glassBg": "rgba(22, 28, 38, 0.78)",
        },
        "motion": {
            "cameraGrammar": c["camera_grammar"],
            "easingFeel": c["easing_feel"],
            "steppedAnimationFps": c["stepped_animation_fps"],
            "transitions": c["transitions"],
        },
        "moodPalettes": palettes,
    }
    return (
        f"// X-Ray Auto-Generated HyperFrames 2D Overlay Theme — Style: {pack['style_name']}\n"
        f"// Import or reference inside your HyperFrames `<topic>/resources/composite/` project.\n\n"
        f"export const OVERLAY_THEME = {json.dumps(theme_obj, indent=2)} as const;\n\n"
        f"export type OverlayTheme = typeof OVERLAY_THEME;\n"
    )


def render_style_dna_md(pack: dict[str, Any]) -> str:
    fmt = pack["format"]
    col = pack["color_invariants"]
    surf = pack["surface_and_ink"]
    depth = pack["depth_and_composition"]
    subj = pack["subjects_and_devices"]
    cam = pack["camera_and_motion"]
    typo = pack["typography_and_hud"]
    aud = pack["audio_profile"]

    mood_rows = "\n".join(
        f"| `{m['id']}` | {m.get('share_pct', 0):.1f}% | `{m['target_metrics']['sky_zenith_hex']}` → `{m['target_metrics']['sky_horizon_hex']}` "
        f"| `{m['target_metrics']['highlight_hex']}` | `{m['target_metrics']['shadow_hex']}` (`{m['target_metrics']['shadow_hue_deg']}°`) "
        f"| `p5={m['target_metrics']['luma_p5']:.2f}`, `p50={m['target_metrics']['luma_p50']:.2f}`, `p95={m['target_metrics']['luma_p95']:.2f}` |"
        for m in pack["moods"]
    )
    do_not = "\n".join(f"- {item}" for item in pack["originality_guardrails"].get("do_not_copy", []))
    must_keep = "\n".join(f"- {item}" for item in pack["originality_guardrails"].get("must_keep_invariants", []))

    return f"""# Style DNA — `{pack["style_name"]}`

> {pack["source_summary"]}

- **Medium:** `{pack["medium"]}`
- **Engine Route:** `{pack["engine_route"]}` (Fidelity: `{pack["fidelity_expectation"]}`)
- **Cohesion Score:** `{pack["cohesion"]["cohesion_score"]}/100` across `{pack["cohesion"]["video_count"]}` reference video(s)
- **Format:** `{fmt["recommended_width"]}×{fmt["recommended_height"]}` (`{fmt["dominant_aspect"]}`), container `{fmt["container_fps"]} fps`, effective animation `{fmt["effective_fps"]} fps` (stepped: `{fmt["stepped_animation_detected"]}`)

---

## 1. Surface, Outline & Post-Processing Invariants

- **Ink / Outline Split:** `{surf["ink_split"]}`
  - Subject Ink: `{surf["subject_ink_px_1080w"]} px` (@1080w) · Ink Color: `{surf["ink_hex"]}`
  - Prop Ink: `{surf["prop_ink_px_1080w"]} px` · World Ink: `{surf["world_ink_px_1080w"]} px`
- **Shading Model:** `{surf["shading_model"]}`
- **Film Grain:** `{surf["grain_mode"]}` (`sigma ≈ {surf["grain_sigma_target"]}`)
- **Bloom / Glow:** `{surf["bloom_level"]}` · **Vignette:** `{surf["vignette"]}` · **Chromatic Aberration:** `{surf["chromatic_aberration"]}`

---

## 2. Color Science & Extracted Multi-Mood Palettes

- **Global Tonal Envelope:** `p5 = {col["luma"]["p5"]:.2f}` · `p50 = {col["luma"]["p50"]:.2f}` · `p95 = {col["luma"]["p95"]:.2f}` · Median Saturation `= {col["luma"]["sat_p50"]:.2f}` · Colorfulness `= {col["luma"]["colorfulness"]}`
- **Shadow vs. Highlight Split:** `{col["shadow_highlight_split"]["shadow_temp"]}` shadows (`{col["shadow_highlight_split"]["shadow_hue_deg"]}°`, sat `{col["shadow_highlight_split"]["shadow_sat"]:.2f}`) paired with `{col["shadow_highlight_split"]["highlight_temp"]}` highlights (`{col["shadow_highlight_split"]["highlight_hue_deg"]}°`).

| Mood ID | Share | Sky Zenith → Horizon | Highlight | Shadow Fill | Luma Targets |
|---|---|---|---|---|---|
{mood_rows}

---

## 3. Spatial Depth, Subjects & Visual Metaphors

- **Depth Layers:** `{depth["depth_layers"]}` · **Foreground Bokeh:** `{depth["foreground_bokeh"]}` · **Lens Feel:** `{depth["lens_feel"]}` · **DOF:** `{depth["dof_style"]}`
- **Framing Bias:** `{depth["framing_bias"]}`
- **Subject / Character Tier:** `{subj["character_tier"]}` (head-to-body `{subj.get("head_to_body_ratio")}`, face: `{subj.get("face_style")}`, hat shadows: `{subj.get("hat_cast_shadows")}`)
- **Original Archetype Direction:** {subj.get("original_archetype_swap")}
- **Recurring Explainer Devices:** {", ".join(f"`{d}`" for d in subj.get("explainer_devices", []))}

---

## 4. Camera, Motion & 2D Typography / HUD

- **Camera Grammar:** `{cam["camera_grammar"]}` (`{cam["cuts_per_min"]}` cuts/min, median shot `{cam["median_shot_s"]} s`, hook cuts in 0–5 s: `{cam["hook_cuts_0_5s"]}`)
- **Hold Policy:** `{cam["static_hold_policy"]}` · **Easing:** `{cam["easing_feel"]}` · **Stepped FPS:** `{cam["stepped_animation_fps"]}`
- **Transitions:** {", ".join(f"`{tr}`" for tr in cam.get("transitions", []))}
- **Captions:** `enabled={typo["captions_enabled"]}` at `y = {typo["caption_y_percent"]}%`, `{typo["font_family"]}` (`{typo["font_weight"]}`), `{typo["words_per_chunk"]}` words/chunk, fill `{typo["fill_hex"]}`, stroke `{typo["stroke_px_1080w"]} px` `{typo["stroke_hex"]}`, animation `{typo["caption_animation"]}`.
- **HUD Overlays:** {", ".join(f"`{h}`" for h in typo.get("hud_elements", [])) or "none"} (accent `{typo["hud_accent_hex"]}`)

---

## 5. Audio Mastering & Originality Guardrails

- **Audio Profile:** `{aud["profile"]}` (`{aud["target_lufs"]} LUFS`, `LRA {aud["target_lra_lu"]} LU`, true peak `{aud["true_peak_dbtp"]} dBTP`, SFX target `{aud["sfx_hits_per_sec_target"]} hits/s`, pre-punchline mute `{aud["pre_punchline_mute_s"]} s`).

### Must-Keep Craft Invariants
{must_keep}

### Originality Firewall (Never Copy)
{do_not}
"""


def render_story_grammar_md(pack: dict[str, Any]) -> str:
    sg = pack["story_grammar"]
    cam = pack["camera_and_motion"]
    acts = "\n".join(f"{i + 1}. {step}" for i, step in enumerate(sg.get("act_structure", [])))
    return f"""# Story & Pacing Grammar — `{pack["style_name"]}`

Empirical pacing & retention rules extracted from `{pack["cohesion"]["video_count"]}` reference video(s).

## Pacing Targets
- **Typical Runtime:** `~{pack["format"]["median_duration_s"]:.1f} s`
- **Cut Cadence:** `{cam["cuts_per_min"]} cuts/min` (median shot `{cam["median_shot_s"]} s`)
- **Hook Velocity (`0–5 s`):** `{cam["hook_cuts_0_5s"]}` cut(s) — {sg.get("hook_pattern")}
- **Visual Reset Interval:** Introduce a visual change (cut, prop reveal, expression snap, zoom, or HUD pop) roughly every **`{sg.get("visual_reset_interval_s")} s`**.
- **Camera Motion Mix:** Static `{cam["kinetics_measured"]["static_pct"]}%` · Creeping Drift `{cam["kinetics_measured"]["creeping_drift_pct"]}%` · Smooth Glide `{cam["kinetics_measured"]["smooth_glide_pct"]}%` · Whip-Pan `{cam["kinetics_measured"]["whip_pan_pct"]}%`.

## Beat & Act Architecture
{acts}

## Mood Arc Rule
Cycle across `{len(pack["moods"])}` extracted lighting mood(s) ({", ".join(f"`{m['id']}`" for m in pack["moods"])}) to visually punctuate story acts and keep viewer attention fresh.
"""


def build_pack(forensics_path: Path, audit_path: Path | None, name: str, out_dir: Path) -> Path:
    forensics = json.loads(forensics_path.read_text(encoding="utf-8"))
    audit = json.loads(audit_path.read_text(encoding="utf-8")) if (audit_path and audit_path.exists()) else None

    pack = merge_defaults(forensics, audit, name)
    out_dir.mkdir(parents=True, exist_ok=True)

    (out_dir / "style_pack.json").write_text(json.dumps(pack, indent=2), encoding="utf-8")
    (out_dir / "STYLE_DNA.md").write_text(render_style_dna_md(pack), encoding="utf-8")
    (out_dir / "STORY_GRAMMAR.md").write_text(render_story_grammar_md(pack), encoding="utf-8")
    (out_dir / "moods_generated.py").write_text(render_moods_py(pack), encoding="utf-8")
    (out_dir / "overlay_theme.ts").write_text(render_overlay_theme_ts(pack), encoding="utf-8")
    (out_dir / "audio_profile.json").write_text(json.dumps(pack["audio_profile"], indent=2), encoding="utf-8")
    (out_dir / "qa_thresholds.json").write_text(json.dumps(pack["qa_thresholds"], indent=2), encoding="utf-8")

    print(f"[xray] Built Style Pack '{pack['style_name']}' -> {out_dir}")
    print(f"[xray]   Medium: {pack['medium']} | Engine Route: {pack['engine_route']} | Moods: {len(pack['moods'])}")
    return out_dir / "style_pack.json"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="X-Ray Portable Style Pack Synthesizer.")
    parser.add_argument("--forensics", required=True, help="Path to forensics.json produced by xray_scan.py.")
    parser.add_argument("--audit", default=None, help="Optional path to Brain B visual_audit.json.")
    parser.add_argument("--name", required=True, help="Kebab-case Style Pack name (e.g. 'clay-noir').")
    parser.add_argument("--out-dir", required=True, help="Output directory for generated Style Pack files.")
    args = parser.parse_args(argv)

    build_pack(
        forensics_path=Path(args.forensics),
        audit_path=Path(args.audit) if args.audit else None,
        name=args.name,
        out_dir=Path(args.out_dir),
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
