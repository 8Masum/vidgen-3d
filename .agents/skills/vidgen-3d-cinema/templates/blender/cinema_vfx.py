"""
VidGen 3D — Blender Camera Choreography, Optical DOF & Holographic Cyan X-Ray / VFX (`bpy`).
"""

from __future__ import annotations

import math
import bpy


def setup_camera_with_dof(
    scene: bpy.types.Scene,
    location: tuple[float, float, float] = (0.2, -5.2, 1.55),
    target_loc: tuple[float, float, float] = (0.0, 0.2, 1.32),
    lens_mm: float = 38.0,
    fstop: float = 3.2,
    use_dof: bool = True,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Create a vertical 9:16 cinema camera locked onto a trackable Empty focus target."""
    target = bpy.data.objects.new("VidGen_CamTarget", None)
    target.location = target_loc
    scene.collection.objects.link(target)

    cam_data = bpy.data.cameras.new("VidGen_Camera")
    cam_data.lens = lens_mm
    cam_data.clip_start = 0.1
    cam_data.clip_end = 400.0
    cam_data.dof.use_dof = use_dof
    cam_data.dof.focus_object = target
    cam_data.dof.aperture_fstop = fstop

    cam_obj = bpy.data.objects.new("VidGen_Camera", cam_data)
    cam_obj.location = location
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    track = cam_obj.constraints.new(type="TRACK_TO")
    track.target = target
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"
    return cam_obj, target


def keyframe_camera_move(
    cam_obj: bpy.types.Object,
    target_obj: bpy.types.Object,
    frame: int,
    cam_loc: tuple[float, float, float],
    target_loc: tuple[float, float, float],
    lens_mm: float | None = None,
    interpolation: str = "BEZIER",
) -> None:
    """Insert deterministic camera + target keyframes (use CONSTANT for hard cuts, BEZIER for glides/whip-pans)."""
    cam_obj.location = cam_loc
    cam_obj.keyframe_insert("location", frame=frame)
    target_obj.location = target_loc
    target_obj.keyframe_insert("location", frame=frame)
    if lens_mm is not None:
        cam_obj.data.lens = lens_mm
        cam_obj.data.keyframe_insert("lens", frame=frame)

    for obj in (cam_obj, target_obj):
        if obj.animation_data and obj.animation_data.action:
            for fc in obj.animation_data.action.fcurves:
                for kp in fc.keyframe_points:
                    if int(kp.co.x) == frame:
                        kp.interpolation = interpolation


def make_hologram_xray_material(
    name: str = "VidGen_HologramXray",
    base_color: tuple[float, float, float, float] = (0.14, 0.56, 0.72, 1.0),
    rim_color: tuple[float, float, float, float] = (0.42, 0.94, 0.96, 1.0),
    strength: float = 3.2,
) -> bpy.types.Material:
    """True Blender Shader-Node Holographic Cyan Fresnel X-Ray material (matches Reels 1, 3, 7)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = strength

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.38

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.1
    ramp.color_ramp.elements[0].color = base_color
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = rim_color

    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], emit.inputs["Color"])
    nt.links.new(lw.outputs["Facing"], mix_sh.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix_sh.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])

    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def add_volumetric_beam(
    name: str,
    location: tuple[float, float, float],
    rotation_deg: tuple[float, float, float] = (20.0, -25.0, 0.0),
    radius: float = 2.0,
    depth: float = 9.0,
    color: tuple[float, float, float, float] = (1.0, 0.84, 0.58, 1.0),
    strength: float = 0.22,
) -> bpy.types.Object:
    """Soft edge-faded sun shaft / watchtower searchlight cone."""
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=radius, radius2=0.08, depth=depth, location=location)
    cone = bpy.context.active_object
    cone.name = name
    cone.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    for p in cone.data.polygons:
        p.use_smooth = True
    if hasattr(cone, "visible_shadow"):
        cone.visible_shadow = False

    mat = bpy.data.materials.new(f"{name}_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = color
    emit.inputs["Strength"].default_value = 1.6

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.45
    # Facing = 0 at center of cone, 1 at grazing edges -> (1 - Facing)^2.2 fades cleanly to 0 at edges!
    inv = nt.nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 2.4
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = min(0.18, strength)

    nt.links.new(lw.outputs["Facing"], inv.inputs[1])
    nt.links.new(inv.outputs["Value"], pw.inputs[0])
    nt.links.new(pw.outputs["Value"], mul.inputs[0])
    nt.links.new(mul.outputs["Value"], mix_sh.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix_sh.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])

    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    cone.data.materials.append(mat)
    return cone
