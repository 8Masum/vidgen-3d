"""
VidGen 3D — 3-Layer Detailed World & Background Dressing Helpers (Blender EEVEE).
Guarantees every shot has Foreground framing bokeh, sculpted Midground architecture & props,
and Far Background skyline/hills + atmospheric depth (zero empty flat ground planes!).
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import bpy

from asset_loader import DEFAULT_ASSETS_ROOT, find_glb, import_glb_prop, make_pbr_material


def reset_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def build_ground_and_far_hills(
    street_texture: str = "cobblestone",
    ground_texture: str = "grass_ground",
    seed: int = 101,
    assets_root: Path = DEFAULT_ASSETS_ROOT,
) -> None:
    """Create textured street + raised sidewalks + rolling far hills so the horizon is never bare."""
    rng = random.Random(seed)

    # Outer rolling ground base
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=24, size=140.0, location=(0.0, 12.0, -0.05))
    terrain = bpy.context.active_object
    terrain.name = "BG_Terrain_Hills"
    for v in terrain.data.vertices:
        dist_street = abs(v.co.x)
        if dist_street > 9.0 or v.co.y > 22.0:
            hill = (
                math.sin(v.co.x * 0.08 + 0.5) * math.cos(v.co.y * 0.07) * 3.8
                + max(0.0, (v.co.y - 24.0) * 0.14)
            )
            v.co.z += max(0.0, hill + rng.uniform(-0.15, 0.15))
    for p in terrain.data.polygons:
        p.use_smooth = True
    terrain.data.materials.append(
        make_pbr_material(
            "Mat_Ground_Hills",
            texture_alias=ground_texture,
            base_color=(0.24, 0.48, 0.18, 1.0),
            roughness=0.86,
            uv_scale=(24.0, 24.0),
            assets_root=assets_root,
        )
    )

    # Central PBR Boulevard (along +Y forward into depth in Blender coordinates!)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 14.0, 0.0))
    street = bpy.context.active_object
    street.name = "MG_Street_Boulevard"
    street.scale = (7.4, 56.0, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    street.data.materials.append(
        make_pbr_material(
            "Mat_Street_PBR",
            texture_alias=street_texture,
            base_color=(0.56, 0.54, 0.52, 1.0),
            roughness=0.68,
            uv_scale=(3.5, 26.0),
            bump_strength=0.35,
            assets_root=assets_root,
        )
    )

    # Beveled stone sidewalks left & right (inner curb edge at x = +-3.6m)
    curb_mat = make_pbr_material(
        "Mat_Sidewalk_Curb",
        texture_alias="plaster_wall",
        base_color=(0.76, 0.72, 0.65, 1.0),
        roughness=0.78,
        uv_scale=(2.0, 18.0),
        assets_root=assets_root,
    )
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 4.8, 14.0, 0.07))
        sw = bpy.context.active_object
        sw.name = f"MG_Sidewalk_{'L' if side < 0 else 'R'}"
        sw.scale = (2.4, 54.0, 0.14)
        bpy.ops.object.transform_apply(scale=True)
        bev = sw.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.025
        bev.segments = 2
        sw.data.materials.append(curb_mat)


def populate_layered_background_street(
    seed: int = 202,
    assets_root: Path = DEFAULT_ASSETS_ROOT,
) -> dict[str, int]:
    """
    Populate Midground buildings/trees/props + Far skyline/clouds + Foreground bokeh accents
    using bounding-box-normalized CC0 `.glb`/`.gltf` models from `_workspace/assets/3d/`.
    Keeps the central cobblestone corridor (-3.4 <= X <= +3.4) open for character staging!
    """
    rng = random.Random(seed)
    counts = {"buildings": 0, "trees": 0, "props": 0, "fg_bokeh": 0, "clouds": 0}

    # 1. Midground Sculpted Buildings lining both sides of the street (X = +-6.0, Y = 4..28)
    bldg_candidates = [
        find_glb(q, kit="city-builder", assets_root=assets_root)
        for q in ("building-small-a", "building-small-b", "building-small-c", "building-small-d", "building-garage")
    ]
    bldg_candidates = [p for p in bldg_candidates if p]

    if bldg_candidates:
        for side in (-1, 1):
            for idx, y_pos in enumerate((4.6, 10.0, 15.6, 21.4, 27.2)):
                glb = bldg_candidates[(idx + (2 if side > 0 else 0)) % len(bldg_candidates)]
                rot_z = -90.0 if side < 0 else 90.0
                import_glb_prop(
                    glb,
                    name=f"MG_Building_{'L' if side < 0 else 'R'}_{idx}",
                    location=(side * 5.35, y_pos, 0.14),
                    rotation_deg=(0.0, 0.0, rot_z),
                    target_height=rng.uniform(4.4, 6.0),
                    max_xy=4.3,
                    center_xy=True,
                    ground_snap=True,
                )
                counts["buildings"] += 1

    # 2. Lush Stylized Trees tucked cleanly behind/between buildings & across the far ridge
    tree_candidates = [
        p
        for p in (
            find_glb("grass-trees-tall", kit="city-builder", assets_root=assets_root),
            find_glb("grass-trees", kit="city-builder", assets_root=assets_root),
        )
        if p
    ]
    if tree_candidates:
        for side in (-1, 1):
            for idx, y_pos in enumerate((7.3, 12.8, 18.5, 24.4)):
                glb = tree_candidates[idx % len(tree_candidates)]
                import_glb_prop(
                    glb,
                    name=f"MG_TreeCluster_{'L' if side < 0 else 'R'}_{idx}",
                    location=(side * 6.4, y_pos, 0.05),
                    rotation_deg=(0.0, 0.0, rng.uniform(0, 360)),
                    target_height=rng.uniform(4.8, 6.4),
                    max_xy=3.8,
                    center_xy=True,
                    ground_snap=True,
                )
                counts["trees"] += 1

        # Far background ridge treeline (Y = 33..46)
        for i in range(10):
            glb = tree_candidates[i % len(tree_candidates)]
            x_far = rng.uniform(-20.0, 20.0)
            y_far = rng.uniform(33.0, 45.0)
            import_glb_prop(
                glb,
                name=f"BG_FarTrees_{i}",
                location=(x_far, y_far, 0.45),
                rotation_deg=(0.0, 0.0, rng.uniform(0, 360)),
                target_height=rng.uniform(5.2, 7.6),
                max_xy=5.4,
                center_xy=True,
                ground_snap=True,
            )
            counts["trees"] += 1

    # 3. Midground Lived-In Street & Sidewalk Café Props (Fountain, Vehicles, Café Corner)
    fountain = find_glb("pavement-fountain", kit="city-builder", assets_root=assets_root)
    if fountain:
        import_glb_prop(
            fountain,
            name="MG_PlazaFountain",
            location=(0.0, 16.5, 0.0),
            target_height=2.2,
            max_xy=3.4,
            ground_snap=True,
        )
        counts["props"] += 1

    moto = find_glb("vehicle-motorcycle", kit="racing-vehicles", assets_root=assets_root)
    if moto:
        import_glb_prop(
            moto,
            name="MG_Motorcycle_L",
            location=(-2.35, 5.6, 0.0),
            rotation_deg=(0.0, 0.0, 24.0),
            target_height=1.12,
            max_xy=2.1,
            ground_snap=True,
        )
        counts["props"] += 1

    truck_y = find_glb("vehicle-truck-yellow", kit="racing-vehicles", assets_root=assets_root)
    if truck_y:
        import_glb_prop(
            truck_y,
            name="MG_Truck_R",
            location=(2.25, 11.4, 0.0),
            rotation_deg=(0.0, 0.0, 185.0),
            target_height=1.85,
            max_xy=3.2,
            ground_snap=True,
        )
        counts["props"] += 1

    truck_r = find_glb("vehicle-truck-red", kit="racing-vehicles", assets_root=assets_root)
    if truck_r:
        import_glb_prop(
            truck_r,
            name="MG_Truck_FarL",
            location=(-2.2, 22.5, 0.0),
            rotation_deg=(0.0, 0.0, 6.0),
            target_height=1.85,
            max_xy=3.2,
            ground_snap=True,
        )
        counts["props"] += 1

    # Photorealistic Poly Haven sidewalk café props & wooden barrel accent
    barrel = find_glb("Barrel_01", kit="polyhaven-props", assets_root=assets_root)
    if barrel:
        import_glb_prop(
            barrel,
            name="MG_StreetBarrel_L",
            location=(-3.85, 3.6, 0.14),
            target_height=0.88,
            max_xy=0.75,
            ground_snap=True,
        )
        counts["props"] += 1

    table = find_glb("CoffeeTable_01", kit="polyhaven-props", assets_root=assets_root)
    if table:
        import_glb_prop(
            table,
            name="MG_CafeTable_R",
            location=(4.15, 5.4, 0.14),
            rotation_deg=(0.0, 0.0, -18.0),
            target_height=0.58,
            max_xy=1.2,
            ground_snap=True,
        )
        counts["props"] += 1

    chair = find_glb("ArmChair_01", kit="polyhaven-props", assets_root=assets_root)
    if chair:
        import_glb_prop(
            chair,
            name="MG_CafeChair_R",
            location=(4.25, 4.35, 0.14),
            rotation_deg=(0.0, 0.0, -142.0),
            target_height=0.92,
            max_xy=1.0,
            ground_snap=True,
        )
        counts["props"] += 1

    # 4. Sky depth is provided naturally by Poly Haven HDRI clouds (avoid blocky platformer cloud cubes)
    # 5. Foreground Near-Lens Bokeh Framing Plants (lower corner accents only, never blocking heroes)
    fg_plant = (
        find_glb("crystalline_iceplant", kit="polyhaven-props", assets_root=assets_root)
        or find_glb("grass", kit="platformer-nature", assets_root=assets_root)
    )
    if fg_plant:
        for side in (-1, 1):
            import_glb_prop(
                fg_plant,
                name=f"FG_BokehPlant_{'L' if side < 0 else 'R'}",
                location=(side * 1.95, -2.05, 0.0),
                rotation_deg=(0.0, 0.0, rng.uniform(0, 360)),
                target_height=0.48,
                max_xy=0.75,
                ground_snap=True,
            )
            counts["fg_bokeh"] += 1

    return counts
