"""
VidGen 3D — Blender EEVEE Lighting Moods, HDRI Sky & Compositor Presets.
Compatible with Blender 4.2+ / 4.5 LTS (`BLENDER_EEVEE_NEXT`, AgX color management).
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import bpy


MOODS: dict[str, dict[str, Any]] = {
    "dayPbr": {
        "hdri": "day_clear",
        "hdri_strength": 1.15,
        "sky_zenith": (0.14, 0.42, 0.82, 1.0),
        "sky_horizon": (0.64, 0.74, 0.86, 1.0),
        "sun_color": (1.0, 0.95, 0.86),
        "sun_energy": 4.2,
        "sun_rot_deg": (52.0, 12.0, -35.0),
        "sun_angle_deg": 2.4,
        "fill_color": (0.45, 0.68, 0.98),
        "fill_energy": 1.2,
        "exposure": 0.15,
        "fog_density": 0.008,
        "fog_color": (0.68, 0.78, 0.90),
        "bloom_threshold": 1.15,
        "bloom_mix": -0.75,
    },
    "dayMediterranean": {
        "hdri": "day_clear",
        "hdri_strength": 1.35,
        "sky_zenith": (0.04, 0.34, 0.92, 1.0),
        "sky_horizon": (0.44, 0.68, 0.98, 1.0),
        "sun_color": (1.0, 0.96, 0.88),
        "sun_energy": 5.0,
        "sun_rot_deg": (48.0, 10.0, -40.0),
        "sun_angle_deg": 1.8,
        "fill_color": (0.28, 0.56, 0.95),
        "fill_energy": 1.4,
        "exposure": 0.25,
        "fog_density": 0.005,
        "fog_color": (0.58, 0.76, 0.98),
        "bloom_threshold": 1.2,
        "bloom_mix": -0.78,
    },
    "goldenBacklit": {
        "hdri": "golden_sunset",
        "hdri_strength": 1.25,
        "sky_zenith": (0.38, 0.30, 0.48, 1.0),
        "sky_horizon": (0.98, 0.68, 0.38, 1.0),
        "sun_color": (1.0, 0.66, 0.36),
        "sun_energy": 4.8,
        "sun_rot_deg": (72.0, 8.0, 142.0),
        "sun_angle_deg": 3.2,
        "fill_color": (0.44, 0.36, 0.68),
        "fill_energy": 1.35,
        "exposure": 0.2,
        "fog_density": 0.014,
        "fog_color": (0.94, 0.66, 0.44),
        "bloom_threshold": 1.0,
        "bloom_mix": -0.62,
    },
    "nightLantern": {
        "hdri": "night_starry",
        "hdri_strength": 0.45,
        "sky_zenith": (0.01, 0.04, 0.22, 1.0),
        "sky_horizon": (0.04, 0.14, 0.42, 1.0),
        "sun_color": (0.52, 0.68, 1.0),
        "sun_energy": 1.2,
        "sun_rot_deg": (58.0, 0.0, 130.0),
        "sun_angle_deg": 4.0,
        "fill_color": (0.18, 0.32, 0.72),
        "fill_energy": 0.75,
        "exposure": 0.05,
        "fog_density": 0.018,
        "fog_color": (0.05, 0.12, 0.34),
        "bloom_threshold": 0.85,
        "bloom_mix": -0.5,
    },
    "torchCourtyard": {
        "hdri": "night_starry",
        "hdri_strength": 0.35,
        "sky_zenith": (0.06, 0.05, 0.18, 1.0),
        "sky_horizon": (0.28, 0.26, 0.56, 1.0),
        "sun_color": (1.0, 0.74, 0.48),
        "sun_energy": 2.4,
        "sun_rot_deg": (64.0, -10.0, -55.0),
        "sun_angle_deg": 4.5,
        "fill_color": (0.34, 0.34, 0.72),
        "fill_energy": 1.35,
        "exposure": 0.15,
        "fog_density": 0.012,
        "fog_color": (0.22, 0.20, 0.44),
        "bloom_threshold": 0.9,
        "bloom_mix": -0.55,
    },
    "overcastAutumn": {
        "hdri": "overcast_soft",
        "hdri_strength": 1.05,
        "sky_zenith": (0.52, 0.54, 0.58, 1.0),
        "sky_horizon": (0.76, 0.74, 0.72, 1.0),
        "sun_color": (0.98, 0.92, 0.85),
        "sun_energy": 2.4,
        "sun_rot_deg": (55.0, 0.0, -25.0),
        "sun_angle_deg": 8.0,
        "fill_color": (0.58, 0.64, 0.74),
        "fill_energy": 1.1,
        "exposure": 0.05,
        "fog_density": 0.016,
        "fog_color": (0.76, 0.74, 0.72),
        "bloom_threshold": 1.1,
        "bloom_mix": -0.7,
    },
    "rainDesat": {
        "hdri": "overcast_soft",
        "hdri_strength": 0.85,
        "sky_zenith": (0.32, 0.36, 0.42, 1.0),
        "sky_horizon": (0.56, 0.60, 0.66, 1.0),
        "sun_color": (0.82, 0.88, 0.96),
        "sun_energy": 1.6,
        "sun_rot_deg": (60.0, 0.0, -20.0),
        "sun_angle_deg": 12.0,
        "fill_color": (0.46, 0.54, 0.64),
        "fill_energy": 1.0,
        "exposure": -0.05,
        "fog_density": 0.022,
        "fog_color": (0.55, 0.60, 0.66),
        "bloom_threshold": 1.1,
        "bloom_mix": -0.75,
    },
    "winterSnow": {
        "hdri": "overcast_soft",
        "hdri_strength": 1.25,
        "sky_zenith": (0.48, 0.68, 0.98, 1.0),
        "sky_horizon": (0.82, 0.88, 0.98, 1.0),
        "sun_color": (0.98, 0.99, 1.0),
        "sun_energy": 3.6,
        "sun_rot_deg": (50.0, 8.0, -30.0),
        "sun_angle_deg": 3.0,
        "fill_color": (0.48, 0.66, 0.98),
        "fill_energy": 1.5,
        "exposure": 0.25,
        "fog_density": 0.008,
        "fog_color": (0.78, 0.86, 0.98),
        "bloom_threshold": 1.25,
        "bloom_mix": -0.8,
    },
    "hologramGrid": {
        "hdri": None,
        "hdri_strength": 0.08,
        "sky_zenith": (0.002, 0.008, 0.025, 1.0),
        "sky_horizon": (0.004, 0.018, 0.052, 1.0),
        "sun_color": (0.35, 0.85, 1.0),
        "sun_energy": 1.4,
        "sun_rot_deg": (45.0, 0.0, 30.0),
        "sun_angle_deg": 5.0,
        "fill_color": (0.2, 0.65, 0.95),
        "fill_energy": 0.8,
        "exposure": 0.1,
        "fog_density": 0.012,
        "fog_color": (0.005, 0.02, 0.05),
        "bloom_threshold": 0.65,
        "bloom_mix": -0.4,
    },
}


def configure_eevee_engine(
    scene: bpy.types.Scene,
    width: int = 720,
    height: int = 1280,
    fps: int = 30,
    samples: int = 24,
    motion_blur: bool = True,
) -> None:
    """Configure Blender 4.2+/4.5 EEVEE Next for crisp, fast stylized PBR on 2 GB iGPU."""
    engine_id = "BLENDER_EEVEE_NEXT"
    try:
        scene.render.engine = engine_id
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

    # AgX Filmic look for rich high-contrast highlights + saturated cool shadows
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
        scene.view_settings.look = "Medium High Contrast"


def apply_lighting_mood(
    scene: bpy.types.Scene,
    mood_id: str = "dayPbr",
    assets_root: Path | None = None,
    enable_volumetric_fog: bool = True,
) -> dict[str, Any]:
    """Build world HDRI/gradient sky, directional warm key + cool shadow fill, and Glare compositor."""
    spec = MOODS.get(mood_id, MOODS["dayPbr"])
    scene.view_settings.exposure = spec["exposure"]

    # Remove previous VidGen lights
    for obj in list(scene.objects):
        if obj.name.startswith("VidGen_Light_"):
            bpy.data.objects.remove(obj, do_unlink=True)

    # World shader: Poly Haven HDRI if present (real reflections & bounce!), else 2-stop gradient sky
    world = scene.world or bpy.data.worlds.new("VidGenWorld")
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
            cand = assets_root / "hdri" / f"{spec['hdri']}{ext}"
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

    # Primary Sun Key Light (warm, crisp-soft cast shadows)
    sun_data = bpy.data.lights.new("VidGen_Light_SunKey", type="SUN")
    sun_data.color = spec["sun_color"]
    sun_data.energy = spec["sun_energy"]
    sun_data.angle = math.radians(spec["sun_angle_deg"])
    sun_obj = bpy.data.objects.new("VidGen_Light_SunKey", sun_data)
    sun_obj.rotation_euler = tuple(math.radians(a) for a in spec["sun_rot_deg"])
    scene.collection.objects.link(sun_obj)

    # Opposing Cool-Chroma Shadow Fill Sun (keeps shadow sides rich slate-blue / violet, never muddy!)
    fill_data = bpy.data.lights.new("VidGen_Light_CoolFill", type="SUN")
    fill_data.color = spec["fill_color"]
    fill_data.energy = spec["fill_energy"]
    fill_data.use_shadow = False
    fill_obj = bpy.data.objects.new("VidGen_Light_CoolFill", fill_data)
    rx, ry, rz = spec["sun_rot_deg"]
    fill_obj.rotation_euler = (math.radians(55.0), 0.0, math.radians(rz + 165.0))
    scene.collection.objects.link(fill_obj)

    # Atmospheric Mist Pass (never blocks HDRI/Sun light like infinite World VolumeScatter!)
    use_mist = enable_volumetric_fog and spec["fog_density"] > 0
    if use_mist:
        scene.view_layers[0].use_pass_mist = True
        world.mist_settings.use_mist = True
        world.mist_settings.start = 16.0
        world.mist_settings.depth = 75.0
        world.mist_settings.falloff = "QUADRATIC"

    # Compositor: Atmospheric Mist Depth Fog -> Soft Fog Glow Bloom (Blender 4.2+/4.5 safe)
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
