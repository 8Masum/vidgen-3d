"""
VidGen 3D — Blender Asset & PBR Texture Loader.
Loads sculpted CC0 `.glb` assets from `_workspace/assets/3d/` and Poly Haven PBR texture
maps from `_workspace/assets/textures/` using `_workspace/assets/CATALOG.json`.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Iterable

import bpy
from mathutils import Vector


WORKSPACE_ROOT = Path(__file__).resolve().parents[5]
DEFAULT_ASSETS_ROOT = WORKSPACE_ROOT / "_workspace" / "assets"


def srgb_to_linear(rgba: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    """Convert intuitive sRGB 0..1 RGBA values to Blender linear color space for Principled BSDF."""
    def _ch(v: float) -> float:
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (_ch(rgba[0]), _ch(rgba[1]), _ch(rgba[2]), rgba[3] if len(rgba) > 3 else 1.0)


def load_catalog(assets_root: Path = DEFAULT_ASSETS_ROOT) -> dict:
    cat_path = assets_root / "CATALOG.json"
    if not cat_path.exists():
        return {"hdri": {}, "textures": {}, "models_3d": {}}
    return json.loads(cat_path.read_text(encoding="utf-8"))


def find_glb(
    query: str,
    kit: str | None = None,
    assets_root: Path = DEFAULT_ASSETS_ROOT,
) -> Path | None:
    """Find a `.glb` model in `_workspace/assets/3d/` by kit and substring match."""
    catalog = load_catalog(assets_root)
    kits = catalog.get("models_3d", {})
    q = query.lower()
    search_kits = [kit] if (kit and kit in kits) else list(kits.keys())
    for k in search_kits:
        for rel in kits.get(k, []):
            if q in Path(rel).stem.lower():
                p = assets_root / rel
                if p.exists():
                    return p
    return None


def import_glb_prop(
    glb_path: Path,
    name: str,
    location: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rotation_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    scale: float | tuple[float, float, float] = 1.0,
    target_height: float | None = None,
    max_xy: float | None = None,
    center_xy: bool = True,
    ground_snap: bool = True,
    collection: bpy.types.Collection | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    """
    Import a `.glb`/`.gltf` asset cleanly under a single parent Empty with optional
    automatic bounding-box normalization (`target_height`, `max_xy`), XY centering,
    and ground snapping (`min_z = 0`) so models never clip or scale unexpectedly.
    """
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    imported = [o for o in bpy.data.objects if o not in before]

    parent = bpy.data.objects.new(name, None)
    parent.empty_display_size = 0.25
    target_col = collection or bpy.context.scene.collection
    target_col.objects.link(parent)

    top_level = [o for o in imported if o.parent is None]
    for obj in top_level:
        obj.parent = parent

    meshes = [o for o in imported if o.type == "MESH"]
    if smooth:
        for obj in meshes:
            for poly in obj.data.polygons:
                poly.use_smooth = True

    # Inspect native world-space bounding box while parent is at identity origin
    bpy.context.view_layer.update()
    if meshes and (ground_snap or center_xy or target_height is not None or max_xy is not None):
        corners = [obj.matrix_world @ Vector(c) for obj in meshes for c in obj.bound_box]
        min_x = min(c.x for c in corners)
        max_x = max(c.x for c in corners)
        min_y = min(c.y for c in corners)
        max_y = max(c.y for c in corners)
        min_z = min(c.z for c in corners)
        max_z = max(c.z for c in corners)

        dx = -0.5 * (min_x + max_x) if center_xy else 0.0
        dy = -0.5 * (min_y + max_y) if center_xy else 0.0
        dz = -min_z if ground_snap else 0.0
        for obj in top_level:
            obj.location.x += dx
            obj.location.y += dy
            obj.location.z += dz

        if target_height is not None or max_xy is not None:
            native_h = max(1e-4, max_z - min_z)
            native_xy = max(1e-4, max_x - min_x, max_y - min_y)
            s = (target_height / native_h) if target_height is not None else (float(scale) if isinstance(scale, (int, float)) else 1.0)
            if max_xy is not None and s * native_xy > max_xy:
                s = max_xy / native_xy
            scale = (s, s, s)

    parent.location = location
    parent.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    if isinstance(scale, (int, float)):
        parent.scale = (float(scale), float(scale), float(scale))
    else:
        parent.scale = scale
    return parent


def make_pbr_material(
    name: str,
    texture_alias: str | None = None,
    base_color: tuple[float, float, float, float] = (0.65, 0.65, 0.65, 1.0),
    roughness: float = 0.65,
    metallic: float = 0.0,
    uv_scale: tuple[float, float] = (4.0, 4.0),
    bump_strength: float = 0.25,
    assets_root: Path = DEFAULT_ASSETS_ROOT,
) -> bpy.types.Material:
    """Build a Principled BSDF PBR material using Poly Haven maps if available, else procedural micro-noise."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(base_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    loaded_any = False
    if texture_alias:
        tex_dir = assets_root / "textures" / texture_alias
        albedo = next((tex_dir / f"albedo{e}" for e in (".jpg", ".png") if (tex_dir / f"albedo{e}").exists()), None)
        normal = next((tex_dir / f"normal{e}" for e in (".jpg", ".png") if (tex_dir / f"normal{e}").exists()), None)
        rough = next((tex_dir / f"roughness{e}" for e in (".jpg", ".png") if (tex_dir / f"roughness{e}").exists()), None)

        if albedo:
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(str(albedo), check_existing=True)
            nt.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
            nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
            loaded_any = True

        if rough:
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(str(rough), check_existing=True)
            node.image.colorspace_settings.name = "Non-Color"
            nt.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
            nt.links.new(node.outputs["Color"], bsdf.inputs["Roughness"])

        if normal:
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(str(normal), check_existing=True)
            node.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = min(1.0, bump_strength * 2.5)
            nt.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
            nt.links.new(node.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if not loaded_any and bump_strength > 0:
        # Fallback tactile procedural micro-bump so surfaces never look flat plastic
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 18.0
        noise.inputs["Detail"].default_value = 6.0
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def add_diegetic_sign(
    name: str,
    image_path: Path,
    location: tuple[float, float, float],
    size: tuple[float, float] = (1.2, 0.45),
    rotation_deg: tuple[float, float, float] = (90.0, 0.0, 0.0),
    emission_strength: float = 0.25,
) -> bpy.types.Object:
    """Create a crisp weathered 3D plank sign with bevelled wood backing and readable UV front decal."""
    w, h = size
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    board = bpy.context.active_object
    board.name = name
    board.scale = (w, 0.05, h)
    board.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    bpy.ops.object.transform_apply(scale=True)

    bev = board.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.012
    bev.segments = 2

    wood_mat = make_pbr_material(
        f"{name}_Wood",
        texture_alias="wood_planks",
        base_color=(0.35, 0.22, 0.12, 1.0),
        roughness=0.78,
        uv_scale=(1.5, 1.5),
    )
    board.data.materials.append(wood_mat)

    # Front UV plane slightly offset forward
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, -0.028, 0.0))
    front = bpy.context.active_object
    front.name = f"{name}_Face"
    front.scale = (w * 0.94, h * 0.9, 1.0)
    front.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    front.parent = board

    mat = bpy.data.materials.new(f"{name}_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(image_path), check_existing=True)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    bsdf.inputs["Roughness"].default_value = 0.65
    front.data.materials.append(mat)
    return board
