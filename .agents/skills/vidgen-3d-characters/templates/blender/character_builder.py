"""
VidGen 3D — Blender 3D Sculpted Outlined Character Rig Builder (`bpy`).
Replaces flat 2D billboards with smooth subdivided 3D characters wrapped in Blender's
native flipped-normal SOLIDIFY outline modifier, true 3D shadow-casting hats,
high-DPI transparent PIL face decals, and smooth Bezier keyframe acting helpers.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
from pathlib import Path
from typing import Any

import bpy

WORKSPACE_ROOT = Path(__file__).resolve().parents[5]
DEFAULT_DECAL_DIR = WORKSPACE_ROOT / "_workspace" / "temp" / "face-decals"


def _ensure_face_decal_png(
    out_path: Path,
    expression: str,
    skin_style: str,
    face_kwargs: dict[str, Any] | None = None,
) -> Path:
    """Render 512x512 PIL face decal directly if Pillow is in Blender Python, else via system Python."""
    try:
        from face_decals import render_face_decal_png
        return render_face_decal_png(out_path, expression=expression, skin_style=skin_style, **(face_kwargs or {}))
    except ImportError:
        py = shutil.which("python") or shutil.which("python3") or "python"
        script = Path(__file__).resolve().parent / "face_decals.py"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                py,
                str(script),
                "--out",
                str(out_path),
                "--expression",
                expression,
                "--skin-style",
                skin_style,
                "--kwargs-json",
                json.dumps(face_kwargs or {}),
            ],
            check=True,
        )
        return out_path


def _make_outline_mat(name: str, color: tuple[float, float, float, float] = (0.04, 0.02, 0.03, 1.0)) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def _srgb_to_linear(rgba: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    """Convert intuitive sRGB 0..1 colors to Blender linear RGB so skin, hats & clothes stay saturated."""
    def _ch(v: float) -> float:
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (_ch(rgba[0]), _ch(rgba[1]), _ch(rgba[2]), rgba[3] if len(rgba) > 3 else 1.0)


def _make_lit_mat(
    name: str,
    color: tuple[float, float, float, float],
    roughness: float = 0.65,
    metallic: float = 0.02,
    subsurface: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = _srgb_to_linear(color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if subsurface > 0 and "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = subsurface
    return mat


def _add_capsule_mesh(
    name: str,
    radius: float,
    cylinder_length: float,
    location: tuple[float, float, float],
) -> bpy.types.Object:
    """Create a seamless single-mesh rounded capsule (zero outline seam between shoulder & limb)."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=radius, location=location)
    obj = bpy.context.active_object
    obj.name = name
    half = cylinder_length * 0.5
    for v in obj.data.vertices:
        if v.co.z > 1e-4:
            v.co.z += half
        elif v.co.z < -1e-4:
            v.co.z -= half
    obj.data.update()
    return obj


def _add_solidify_outline(
    obj: bpy.types.Object,
    outline_mat: bpy.types.Material,
    thickness: float = 0.018,
) -> None:
    """Apply crisp uniform comic outline using flipped-normal Solidify modifier (Blender EEVEE native!)."""
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(outline_mat)
    mod = obj.modifiers.new("VidGenOutline", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_even_offset = True
    mod.use_flip_normals = True
    mod.material_offset = len(obj.data.materials) - 1
    if hasattr(mod, "use_rim"):
        mod.use_rim = False


def _make_face_decal_mat(name: str, png_path: Path) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.55
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(png_path), check_existing=True)
    tex.extension = "CLIP"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def build_character(
    char_id: str,
    style: str = "peach-tube",
    location: tuple[float, float, float] = (0.0, 0.0, 0.0),
    yaw_deg: float = 0.0,
    shirt_color: tuple[float, float, float, float] = (0.08, 0.44, 0.38, 1.0),
    pants_color: tuple[float, float, float, float] = (0.76, 0.70, 0.58, 1.0),
    hat: str = "straw",
    hat_color: tuple[float, float, float, float] = (0.86, 0.64, 0.24, 1.0),
    expression: str = "happy-arcs",
    decal_dir: Path | None = None,
    face_kwargs: dict[str, Any] | None = None,
) -> dict[str, bpy.types.Object]:
    """
    Build a smooth, 3D-shaded, Solidify-outlined character anchored at ground Z=0 facing -Y (toward camera).
    Returns handle dict: {root, body, head, arm_l, arm_r, leg_l, leg_r, hand_r, face_mat}.
    """
    is_peach = style == "peach-tube"
    outline_thick = 0.017 if is_peach else 0.019
    outline_mat = _make_outline_mat(f"{char_id}_Outline")

    skin_color = (0.96, 0.68, 0.46, 1.0) if is_peach else (0.96, 0.94, 0.91, 1.0)
    skin_mat = _make_lit_mat(f"{char_id}_Skin", skin_color, roughness=0.62, subsurface=0.12 if is_peach else 0.04)
    shirt_mat = _make_lit_mat(f"{char_id}_Shirt", shirt_color, roughness=0.68)
    pants_mat = _make_lit_mat(f"{char_id}_Pants", pants_color, roughness=0.75)
    shoe_mat = _make_lit_mat(f"{char_id}_Shoe", (0.20, 0.12, 0.08, 1.0), roughness=0.55)
    limb_mat = shirt_mat if is_peach else _make_lit_mat(f"{char_id}_Stick", (0.06, 0.04, 0.05, 1.0), roughness=0.8)

    root = bpy.data.objects.new(f"Char_{char_id}_Root", None)
    root.location = location
    root.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    bpy.context.scene.collection.objects.link(root)

    # Torso capsule (Z = 0.64 .. 1.18)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=0.25, location=(0.0, 0.0, 0.90))
    torso = bpy.context.active_object
    torso.name = f"Char_{char_id}_Torso"
    torso.scale = (1.02, 0.86, 1.24)
    bpy.ops.object.transform_apply(scale=True)
    torso.parent = root
    torso.data.materials.append(shirt_mat)
    _add_solidify_outline(torso, outline_mat, outline_thick)

    # Smooth rounded pelvis / shorts band (for peach-tube tier, no sharp flat cylinder lip)
    if is_peach:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=26, ring_count=16, radius=0.238, location=(0.0, 0.0, 0.69))
        pelvis = bpy.context.active_object
        pelvis.name = f"Char_{char_id}_Pelvis"
        pelvis.scale = (1.02, 0.87, 0.62)
        bpy.ops.object.transform_apply(scale=True)
        pelvis.parent = torso
        pelvis.data.materials.append(pants_mat)
        _add_solidify_outline(pelvis, outline_mat, outline_thick * 0.85)

    # Head Pivot & Oblate Smooth 3D Sphere (Z = 1.48)
    head_pivot = bpy.data.objects.new(f"Char_{char_id}_HeadPivot", None)
    head_pivot.location = (0.0, 0.0, 1.44)
    head_pivot.parent = root
    bpy.context.scene.collection.objects.link(head_pivot)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=22, radius=0.28, location=(0.0, 0.0, 0.0))
    head = bpy.context.active_object
    head.name = f"Char_{char_id}_Head"
    head.scale = (1.04, 0.95, 0.94)
    bpy.ops.object.transform_apply(scale=True)
    head.parent = head_pivot
    head.data.materials.append(skin_mat)
    _add_solidify_outline(head, outline_mat, outline_thick)

    # Ears for peach-tube
    if is_peach:
        for side in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.055, location=(side * 0.285, 0.01, -0.01))
            ear = bpy.context.active_object
            ear.name = f"Char_{char_id}_Ear_{'L' if side < 0 else 'R'}"
            ear.scale = (0.55, 0.8, 1.05)
            bpy.ops.object.transform_apply(scale=True)
            ear.parent = head_pivot
            ear.data.materials.append(skin_mat)
            _add_solidify_outline(ear, outline_mat, outline_thick * 0.65)

    # Curved Front Face Decal sitting snugly on -Y (front toward camera)
    decals_root = decal_dir or DEFAULT_DECAL_DIR
    png_path = _ensure_face_decal_png(
        decals_root / f"{char_id}_{expression}.png",
        expression=expression,
        skin_style=style,
        face_kwargs=face_kwargs,
    )
    bpy.ops.mesh.primitive_plane_add(size=0.47, location=(0.0, -0.282, -0.005))
    face_plane = bpy.context.active_object
    face_plane.name = f"Char_{char_id}_FaceDecal"
    face_plane.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    # Subtle shrinkwrap onto head sphere so decal follows 3D curvature cleanly!
    sub = face_plane.modifiers.new("Sub", "SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = 3
    sub.render_levels = 3
    sw = face_plane.modifiers.new("Wrap", "SHRINKWRAP")
    sw.target = head
    sw.offset = 0.004
    face_plane.parent = head_pivot
    face_mat = _make_face_decal_mat(f"{char_id}_FaceMat", png_path)
    face_plane.data.materials.append(face_mat)
    if hasattr(face_plane, "visible_shadow"):
        face_plane.visible_shadow = False

    # 3D Hat (casts authentic soft EEVEE brow shadow!)
    if hat != "none":
        hat_mat = _make_lit_mat(f"{char_id}_Hat", hat_color, roughness=0.58)
        band_mat = _make_lit_mat(f"{char_id}_HatBand", (0.14, 0.42, 0.62, 1.0), roughness=0.5)
        hat_root = bpy.data.objects.new(f"Char_{char_id}_HatRoot", None)
        hat_root.location = (0.0, 0.02, 0.14)
        hat_root.rotation_euler = (math.radians(10.0), 0.0, 0.0)  # Slight jaunty tilt back so brow shadow stays 15-20%
        hat_root.parent = head_pivot
        bpy.context.scene.collection.objects.link(hat_root)

        if hat == "straw":
            bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.41, depth=0.032, location=(0.0, 0.0, 0.0))
            brim = bpy.context.active_object
            brim.parent = hat_root
            brim.data.materials.append(hat_mat)
            _add_solidify_outline(brim, outline_mat, outline_thick * 0.72)

            bpy.ops.mesh.primitive_uv_sphere_add(segments=26, ring_count=14, radius=0.26, location=(0.0, 0.0, 0.02))
            crown = bpy.context.active_object
            crown.scale = (1.0, 1.0, 0.78)
            bpy.ops.object.transform_apply(scale=True)
            crown.parent = hat_root
            crown.data.materials.append(hat_mat)
            _add_solidify_outline(crown, outline_mat, outline_thick * 0.8)

            bpy.ops.mesh.primitive_cylinder_add(vertices=26, radius=0.262, depth=0.055, location=(0.0, 0.0, 0.045))
            band = bpy.context.active_object
            band.parent = hat_root
            band.data.materials.append(band_mat)
        elif hat == "tophat":
            bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.38, depth=0.035, location=(0.0, 0.0, 0.02))
            brim = bpy.context.active_object
            brim.parent = hat_root
            brim.data.materials.append(hat_mat)
            _add_solidify_outline(brim, outline_mat, outline_thick * 0.72)

            bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.24, depth=0.34, location=(0.0, 0.0, 0.19))
            top = bpy.context.active_object
            top.parent = hat_root
            top.data.materials.append(hat_mat)
            _add_solidify_outline(top, outline_mat, outline_thick * 0.8)
        elif hat == "cap":
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.285, location=(0.0, 0.0, -0.02))
            dome = bpy.context.active_object
            dome.scale = (1.02, 0.98, 0.72)
            bpy.ops.object.transform_apply(scale=True)
            dome.parent = hat_root
            dome.data.materials.append(hat_mat)
            _add_solidify_outline(dome, outline_mat, outline_thick * 0.8)

            bpy.ops.mesh.primitive_cylinder_add(vertices=22, radius=0.24, depth=0.03, location=(0.0, -0.18, -0.02))
            bill = bpy.context.active_object
            bill.scale = (0.9, 0.72, 1.0)
            bpy.ops.object.transform_apply(scale=True)
            bill.parent = hat_root
            bill.data.materials.append(hat_mat)
            _add_solidify_outline(bill, outline_mat, outline_thick * 0.65)

    # Articulated Arms (single seamless capsule sleeve + hand) + Right Hand Mount
    arms: dict[str, bpy.types.Object] = {}
    hand_r_mount = None
    arm_r = 0.055 if is_peach else 0.022
    for side, key in ((-1, "arm_l"), (1, "arm_r")):
        piv = bpy.data.objects.new(f"Char_{char_id}_{key}", None)
        piv.location = (side * 0.255, 0.0, 1.07)
        piv.parent = root
        bpy.context.scene.collection.objects.link(piv)

        arm_mesh = _add_capsule_mesh(
            f"Char_{char_id}_{key}_Mesh",
            radius=arm_r,
            cylinder_length=0.40,
            location=(0.0, 0.0, -0.20),
        )
        arm_mesh.parent = piv
        arm_mesh.data.materials.append(limb_mat)
        if is_peach:
            _add_solidify_outline(arm_mesh, outline_mat, outline_thick * 0.7)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.064 if is_peach else 0.038, location=(0.0, 0.0, -0.43))
        hand = bpy.context.active_object
        hand.parent = piv
        hand.data.materials.append(skin_mat if is_peach else limb_mat)
        if is_peach:
            _add_solidify_outline(hand, outline_mat, outline_thick * 0.65)

        if side > 0:
            hand_r_mount = bpy.data.objects.new(f"Char_{char_id}_HandRMount", None)
            hand_r_mount.location = (0.0, 0.0, -0.44)
            hand_r_mount.parent = piv
            bpy.context.scene.collection.objects.link(hand_r_mount)
        arms[key] = piv

    # Articulated Legs (single seamless capsule leg + shoes grounded flush at Z = 0)
    legs: dict[str, bpy.types.Object] = {}
    leg_r = 0.060 if is_peach else 0.022
    leg_mat = pants_mat if is_peach else limb_mat
    for side, key in ((-1, "leg_l"), (1, "leg_r")):
        piv = bpy.data.objects.new(f"Char_{char_id}_{key}", None)
        piv.location = (side * 0.115, 0.0, 0.62)
        piv.parent = root
        bpy.context.scene.collection.objects.link(piv)

        leg_mesh = _add_capsule_mesh(
            f"Char_{char_id}_{key}_Mesh",
            radius=leg_r,
            cylinder_length=0.48,
            location=(0.0, 0.0, -0.25),
        )
        leg_mesh.parent = piv
        leg_mesh.data.materials.append(leg_mat)
        if is_peach:
            _add_solidify_outline(leg_mesh, outline_mat, outline_thick * 0.7)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.076, location=(0.0, -0.04, -0.57))
        shoe = bpy.context.active_object
        shoe.scale = (0.85, 1.35, 0.65)
        bpy.ops.object.transform_apply(scale=True)
        shoe.parent = piv
        shoe.data.materials.append(shoe_mat)
        if is_peach:
            _add_solidify_outline(shoe, outline_mat, outline_thick * 0.65)
        legs[key] = piv

    return {
        "root": root,
        "torso": torso,
        "head": head_pivot,
        "arm_l": arms["arm_l"],
        "arm_r": arms["arm_r"],
        "leg_l": legs["leg_l"],
        "leg_r": legs["leg_r"],
        "hand_r": hand_r_mount,
        "face_plane": face_plane,
    }


def keyframe_bouncy_hop(root: bpy.types.Object, start_frame: int, duration: int = 24, height: float = 0.24) -> None:
    """Animate volume-preserving anticipation squash -> airborne stretch -> landing squash."""
    x, y, z0 = root.location
    keys = [
        (start_frame, z0, (1.0, 1.0, 1.0)),
        (start_frame + 3, z0, (1.10, 1.10, 0.84)),
        (start_frame + duration // 2, z0 + height, (0.93, 0.93, 1.14)),
        (start_frame + duration - 4, z0, (1.12, 1.12, 0.82)),
        (start_frame + duration, z0, (1.0, 1.0, 1.0)),
    ]
    for f, z, sc in keys:
        root.location = (x, y, z)
        root.scale = sc
        root.keyframe_insert("location", frame=f)
        root.keyframe_insert("scale", frame=f)
