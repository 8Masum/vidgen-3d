---
name: vidgen-3d-characters
description: >-
  Builds sculpted 3D-shaded cartoon characters with Blender native flipped-normal SOLIDIFY
  outlines, 3D shadow-casting hats, 512x512 transparent PIL 18-expression face decals, and
  Bezier acting curves (`peach-tube` and `ivory-stick` tiers) for VidGen 3D shorts. Use
  whenever creating or upgrading 3D characters, expressions, hats, walk cycles, or acting
  in Blender EEVEE (or Three.js fallback).
---

# VidGen 3D Characters — Solidify-Outlined 3D Rigs, Face Decals & Acting

Replace flat 2D billboards and blocky primitives with **smooth subdivided 3D characters** wrapped in Blender's native **flipped-normal `SOLIDIFY` outline modifier** (`use_flip_normals=True`, `material_offset=1`, `use_even_offset=True`). Characters catch real EEVEE HDRI reflections, subsurface skin warmth, cool-tinted shadows, and soft 3D hat shadows across their foreheads while maintaining razor-sharp dark cartoon silhouettes against an outlineless PBR world.

## 1. Choose Your Rig Tier
Full proportions (`2.9–3.7 HH`), expression catalog, and acting curves live in [`references/RIG_AND_EXPRESSIONS.md`](./references/RIG_AND_EXPRESSIONS.md).

| Tier (`style`) | Look & Skin | Limbs & Best Use |
|---|---|---|
| **`peach-tube`** *(Default)* | Warm peach skin with subtle subsurface scattering (`0.12`), 3D ears, coral blush, white-sclera eyes, chunky waist band | Colored Solidify-outlined tube arms/legs + hands & shoes; expressive comedy & modern brand stories |
| **`ivory-stick`** | Classic warm-ivory 3D sphere head catching cool lavender shadow fill, crisp dot/sclera eyes | Thin dark articulated stick limbs; ensemble crowds, historical/engineering stories, contrasting villains/rivals |

## 2. Primary Blender Templates (`templates/blender/`)
`render_blender.py` puts `templates/blender/` on `PYTHONPATH` automatically:

- [`templates/blender/character_builder.py`](./templates/blender/character_builder.py):
  - `build_character(char_id, style, location, yaw_deg, shirt_color, pants_color, hat, hat_color, expression, decal_dir, face_kwargs)` — returns `{root, torso, head, arm_l, arm_r, leg_l, leg_r, hand_r, face_plane}`.
  - `keyframe_bouncy_hop(root, start_frame, duration, height)` — volume-preserving squash-and-stretch leap curve.
  - Supports 3D hats (`straw`, `tophat`, `cap`, `none`) tilted slightly back (`+10°`) so they cast an authentic 15–20% brow shadow without darkening the eyes.
  - Automatically shrinkwraps the transparent face decal plane smoothly onto the 3D sphere head (`visible_shadow = False`).
- [`templates/blender/face_decals.py`](./templates/blender/face_decals.py):
  - `render_face_decal_png(out_path, expression, skin_style, blush, freckles, mustache, glasses, goggles, sweat_drop)` — generates `512×512` transparent PNGs for all **18 expressions** (`neutral`, `smug`, `grin`, `laughing`, `deadpan`, `shocked`, `panicked-iris`, `angry-teeth`, `annoyed`, `sleepy`, `happy-arcs`, `skeptical`, `determined`, `cringing`, `holding-nose`, `yelling`, `sad`, `blinking`).
  - Automatically falls back to invoking system Python (`PIL`/Pillow) when called from Blender 4.5's bundled Python.

*(Legacy Three.js fallback templates remain in `templates/characterRig.ts` and `templates/faceDecals.ts`.)*

## 3. Acting & Mounting Craft Rules
1. **Prop Mounting:** Parent handheld props (rackets, maps, smartphones, tools) directly to `char["hand_r"]` so props track arm swings with zero floating drift.
2. **Pre-Word Acting Lead (`1–3` frames):** Keyframe facial swaps, head turns (`head.rotation_euler`), and recoil anticipation `1–3` frames *before* the corresponding word or SFX hit.
3. **True 360° Grounding:** Characters stand at `Z = 0` facing `-Y` toward the default camera, cast real EEVEE directional shadows onto textured ground, and rotate cleanly to back views (`yaw_deg = 180`).
4. **Expression Swaps:** Generate per-beat face PNGs and keyframe material/image swaps (or duplicate face planes with `hide_render` keyframes) cleanly on exact cut/reaction frames.

## 4. Verification Checklist
Inspect a close-up and medium EEVEE still via `read_file`:
- Solidify outlines are crisp, uniform, and seam-free on head, torso, hat, and limbs.
- Hat brim casts a clean 15–20% brow shadow while eyes, cheeks, and mouth stay bright and legible.
- Shoes sit flush on `Z = 0` with grounded directional shadows and zero floating gaps.
