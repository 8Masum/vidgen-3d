---
name: vidgen-3d-world
description: >-
  Builds lush 3-layer stylized PBR 3D worlds in Blender 4.5 EEVEE Next with real CC0 `.glb`
  models, Poly Haven 1K HDRIs, PBR texture maps, 9 cinematic lighting moods with cool
  shadows, atmospheric volumetric depth fog, diegetic 3D signs, and AgX Fog Glow bloom
  (plus optional Three.js fallback modules). Use during the world/background stage of
  vidgen-3d, or whenever designing rich foreground/midground/background 3D sets, tuning
  EEVEE lighting moods, or loading `.glb` assets from `_workspace/assets/`.
---

# VidGen 3D World — Blender EEVEE 3-Layer Worlds, Assets & Lighting

Build tactile, cinema-grade miniature-diorama worlds in **Blender 4.5 LTS EEVEE Next** (portable under `_workspace/downloads/blender/` or system PATH) backed by real sculpted CC0 `.glb` models, Poly Haven 1K HDRIs, and PBR textures in `_workspace/assets/CATALOG.json`.

## 1. Mandatory 3-Layer Background Architecture
Never render a hero standing on an empty flat plane. Every exterior or interior scene populates all three spatial planes:

1. **Foreground Framing (`1.8–3.2 m` from lens, bottom/side edges only):** Subtle foliage branches, café props, railings, or flowers loaded from `_workspace/assets/3d/nature-kit/` or `furniture-kit/` so EEVEE optical DOF (`f/2.8–4.0`) melts them into natural depth bokeh without obstructing the hero.
2. **Midground Lived-In World (`3–30 m`):** Sculpted `.glb` buildings (`city-kit-commercial`, `city-kit-suburban`), roads/sidewalks (`city-kit-roads`, Poly Haven `cobblestone` / `asphalt_road` PBR maps), trees, parked vehicles (`car-kit`), beveled weathered wooden signs (`add_diegetic_sign`), and background NPC silhouettes.
3. **Far Background & Atmosphere (`30–140 m`):** Sculpted rolling hills/ridge terrain (`build_ground_and_far_hills`), distant treeline/skyline silhouettes, Poly Haven **1K HDRI sky** (authentic reflections + sky bounce), and subtle EEVEE `ShaderNodeVolumeScatter` depth haze (`volumetric_start = 8m`, `volumetric_end = 110m`).

## 2. Primary Blender EEVEE Templates (`templates/blender/`)
`render_blender.py` adds `templates/blender/` onto `PYTHONPATH` automatically:

| Module | Key Functions | Responsibility |
|---|---|---|
| [`templates/blender/moods.py`](./templates/blender/moods.py) | `MOODS`, `configure_eevee_engine`, `apply_lighting_mood` | Configures `BLENDER_EEVEE_NEXT` (24 samples, GTAO, soft shadows, motion blur, `AgX - Punchy`), loads Poly Haven HDRIs, builds warm key + cool-chroma opposing fill lights, volumetric fog, and Compositor Fog Glow bloom across all **9 moods** |
| [`templates/blender/asset_loader.py`](./templates/blender/asset_loader.py) | `load_catalog`, `find_glb`, `import_glb_prop`, `make_pbr_material`, `add_diegetic_sign` | Queries `_workspace/assets/CATALOG.json`, imports `.glb` kits cleanly under animated Empty parents, builds Principled BSDF materials from Poly Haven diffuse/normal/roughness maps, and builds beveled diegetic signs |
| [`templates/blender/world_builder.py`](./templates/blender/world_builder.py) | `reset_scene`, `build_ground_and_far_hills`, `populate_layered_background_street` | One-call 3-layer ground/hills/boulevard + `.glb` street dressing starter ready to customize per story |

*(Legacy WebGL/Three.js fallback templates remain in `templates/lightingMoods.ts`, `proceduralTextures.ts`, and `cutawayAndPost.tsx` for lightweight web-only scenes.)*

## 3. Nine Measured Lighting Moods (`MOODS` in `moods.py`)
Full hex palettes and tonal targets (`p5 ≈ 0.10–0.15`, `p95 ≈ 0.73–0.91`) live in [`references/LIGHTING_PALETTES.md`](./references/LIGHTING_PALETTES.md) and [`references/CUTAWAYS_AND_PROPS.md`](./references/CUTAWAYS_AND_PROPS.md):

- `dayPbr` · `dayMediterranean` · `goldenBacklit` · `nightLantern` · `torchCourtyard` · `overcastAutumn` · `rainDesat` · `winterSnow` · `hologramGrid`

Always pair a warm sun/practical key with a cool opposing fill (`#254975` day / `#484A98` torch / `#44364E` golden) so shadows carry rich chromatic depth instead of muddy grey.

## 4. Low-VRAM / Integrated GPU Performance Guardrails
- Render at **`720×1280` (30 fps)** with `samples=24`, `volumetric_tile_size="8"`, and **1K** HDRIs/textures (keeps VRAM comfortably under 2 GB).
- Prefer instanced/linked duplicates (`obj.data`) when repeating trees, flowers, or buildings.
- Keep world meshes completely outlineless (`0 px` world ink) — characters carry the dark outline via Solidify.

## 5. Verification Checklist
1. Render single-frame stills for every mood beat via `render_blender.py --frame <N>` and inspect with `read_file`.
2. Verify all 3 depth layers read clearly (FG bokeh, sculpted `.glb` MG, distant hills/HDRI sky), directional shadows hold cool chromatic tint, and no bare flat ground stretches to the horizon.
