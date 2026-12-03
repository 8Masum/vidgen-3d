---
name: vidgen-3d
description: >-
  Master orchestrator for VidGen 3D vertical animated shorts (9:16, 30 fps) built on the
  hybrid Blender 4.5 EEVEE + CC0 3D Asset Library + HyperFrames 2D Compositor + Full Soundscape
  Audio pipeline. Produces Rick's Clips / Segment Zero quality stylized PBR 3D worlds with
  detailed 3-layer backgrounds, Solidify-outlined 3D characters, HDRI + multi-mood lighting,
  holographic cyan X-ray explainers, crisp pop captions/HUD, and rich ambience + Foley +
  -14 LUFS audio. Use whenever creating a VidGen 3D video, animated 3D marketing short,
  stylized 3D explainer reel, or Rick's Clips / Segment Zero style short.
---

# VidGen 3D — Master Production Orchestrator (Blender EEVEE + HyperFrames)

VidGen 3D combines **Blender 4.5 LTS EEVEE Next** (scripted via Python `bpy` with real sculpted CC0 `.glb` assets, Poly Haven 1K HDRIs, and PBR textures) for cinema-grade 3D plates with **HyperFrames (`<video class="clip">` + GSAP)** for instant-edit 2D captions/HUD/CTAs and a full **Soundscape + Foley + Voiceover `-14 LUFS`** audio pipeline.

## Production Stack
- **3D Renderer:** Blender 4.5 LTS (portable install under `_workspace/downloads/blender/` or system PATH; `BLENDER_EEVEE_NEXT`, AgX Filmic, SSAO, soft shadows, volumetrics, optical DOF, Fog Glow compositor). Default target: **`720×1280` (30 fps)** for fast turnaround even on 2 GB integrated GPUs (matching all 7 benchmark reels), optional `1080×1920`.
- **CC0 3D Assets, HDRIs & PBR Maps:** `_workspace/assets/CATALOG.json` (`_workspace/assets/3d/*/*.glb`, `hdri/*.hdr`, `textures/*/`). Refetch/extend via `_workspace/scripts/fetch_cc0_assets.py`.
- **2D Overlay Compositor:** HyperFrames (`templates/hyperframes/index.html` copied into `<topic>/resources/composite/`, layering 2D HTML/GSAP overlays over the rendered EEVEE `.mp4` plate).
- **Audio & QA:** ElevenLabs MCP (when connected) + `vidgen-3d-audio-qa/scripts/audio_engine.py` (ambience beds + 16 Foley cues + adaptive underscore + `-14 LUFS` / `-11 LUFS` master) + `qa_audit.py`.

## Non-Negotiable Quality Guarantees (Foreground, Background & Soundings)
1. **World vs. Character Ink Split:** Keep the 3D environment **outlineless stylized PBR** using real `.glb` assets + PBR textures + HDRI reflections (`0 px` world ink). Reserve bold uniform dark outlines strictly for **3D-shaded Solidify-outlined characters**.
2. **Mandatory 3-Layer Visual Depth (Never Empty Flat Planes):**
   - **Foreground:** Out-of-focus near-lens framing props at bottom corners (`> 1.8 m` from lens) melted softly by optical DOF (`f/2.8–4.0`).
   - **Midground:** Sculpted `.glb` buildings, foliage, street furniture, diegetic 3D wooden signs/chalkboards, practical warm point lights, and lived-in background props/NPCs.
   - **Far Background:** Sculpted distant terrain hills/skyline silhouettes + Poly Haven HDRI sky + subtle EEVEE atmospheric depth fog.
3. **Mandatory 4-Layer Acoustic Soundscape ("Soundings"):** Every narrated or sound-designed reel layers: (a) continuous scene-matched **environmental ambience** (`city_street`, `tropical_beach`, `cafe_crowd`, `nature_day`, `night_crickets`, `rain_ambience`), (b) frame-locked **Foley SFX** (`2–3 hits/s`), (c) ducked **adaptive underscore** with `0.3 s` pre-punchline mute, and (d) expressive **voiceover** (`3.1–3.6 words/s`), mastered cleanly to `-14.0 LUFS` (`broadcast`) or `-11.0 LUFS` (`mobile-hot`).
4. **Originality & Cleanliness:** Every script, character, prop, and CTA is 100% original to the user's brief (never hardcode third-party channel marks). Follow `AGENTS.md`: working scripts/plates in `<topic>/resources/`, final exports ONLY in `<topic>/contents/`, zero loose root files.

## Companion Skill Routing Table

| Stage / Need | Companion Skill | Primary Blender & HyperFrames Tooling |
|---|---|---|
| Reverse engineer a custom visual style from 3–7 reference videos | [`xray`](../xray/SKILL.md) | `scripts/xray_scan.py`, `xray_build_pack.py`, `xray_compare.py` → portable Style Pack |
| 3-layer PBR worlds, CC0 `.glb` kits, HDRIs, 9 moods, volumetrics | [`vidgen-3d-world`](../vidgen-3d-world/SKILL.md) | `templates/blender/moods.py`, `asset_loader.py`, `world_builder.py` |
| Solidify-outlined 3D characters, 3D hats, 18 face decals, acting | [`vidgen-3d-characters`](../vidgen-3d-characters/SKILL.md) | `templates/blender/character_builder.py`, `face_decals.py` |
| Camera glides/whip-pans, X-ray shaders, HyperFrames 2D overlays | [`vidgen-3d-cinema`](../vidgen-3d-cinema/SKILL.md) | `templates/blender/cinema_vfx.py`, `templates/hyperframes/index.html` |
| Headless EEVEE render, ambience + Foley + `-14 LUFS`, QA audit | [`vidgen-3d-audio-qa`](../vidgen-3d-audio-qa/SKILL.md) | `scripts/render_blender.py`, `scripts/audio_engine.py`, `scripts/render_video.mjs`, `scripts/qa_audit.py` |

Deep references: [`references/STYLE_DNA.md`](./references/STYLE_DNA.md) · [`references/STORY_GRAMMAR.md`](./references/STORY_GRAMMAR.md) · Included 100% CC0 look-dev benchmark: [`docs/assets/eevee-lookdev-preview.png`](../../../docs/assets/eevee-lookdev-preview.png) *(optional personal look-dev reference frames can be dropped locally under `references/frames/`, which is gitignored for clean 100% original sharing)*.

## 6-Step Production Pipeline

### 1. Topic Check & Preset Lock
- Confirm `<topic-name>/resources/` and `<topic-name>/contents/` per `AGENTS.md`.
- **Custom Style Pack (Optional):** If the user supplied 3–7 reference videos to clone a custom look, run [`xray`](../xray/SKILL.md) first to generate `<topic>/resources/style-pack/` (`moods_generated.py`, `overlay_theme.ts`, `audio_profile.json`, `qa_thresholds.json`), then import those drop-in modules in Steps 3–6 below.
- Lock: **Resolution** (`720×1280` default / `1080×1920`), **Mood Arc** (2–5 moods from `moods.py` or `moods_generated.py`), **Character Tier** (`peach-tube` or `ivory-stick`), **Camera Grammar** (`glider`, `whip-hybrid`, `fast-cut`), **Ambience Bed**, and **Overlays** (`pop-captions`, `dark-glass-hud`, optional `EndCardCta`).

### 2. Story, Beat Sheet & Soundscape Plan
- Draft `<topic>/resources/SCRIPT.md` using [`templates/starter/SCRIPT_TEMPLATE.md`](./templates/starter/SCRIPT_TEMPLATE.md) and [`references/STORY_GRAMMAR.md`](./references/STORY_GRAMMAR.md).
- Lock VO audio + `words.json` (or explicit beat timestamps if silent) AND draft `<topic>/resources/cues.json` specifying `ambiences[]`, `cues[]`, `acts[]`, and `mutes[]`.

### 3. Assemble 3-Layer Blender EEVEE Scene (`bpy`)
- Read `_workspace/assets/CATALOG.json` to pick sculpted `.glb` models, HDRIs, and PBR maps.
- Write `<topic>/resources/scene_build.py` importing `moods`, `asset_loader`, `world_builder`, `character_builder`, and `cinema_vfx` (automatically placed on `PYTHONPATH` by `render_blender.py`).

### 4. Fast Single-Frame Look-Dev Stills (Before Full Render!)
- Render 3–5 hero beat frames in seconds via `render_blender.py --script <scene.py> --frame <N> --out <still.png>` and inspect **every PNG** with `read_file`.
- Verify: rich 3-layer depth (FG bokeh + sculpted MG + far BG/skyline), `p5 ≈ 0.10–0.15` / `p95 ≈ 0.73–0.91` contrast, crisp character Solidify outlines + hat brow shadows, and zero empty planes or clipped props.

### 5. Render EEVEE Plate + Master Soundscape + HyperFrames Composite
1. **3D Plate:** `python .agents/skills/vidgen-3d-audio-qa/scripts/render_blender.py --script <scene.py> --start 1 --end <N> --out <topic>/resources/eevee_plate.mp4`
2. **Soundscape Master:** `python .agents/skills/vidgen-3d-audio-qa/scripts/audio_engine.py --cues <cues.json> [--vo <vo.wav>] --profile broadcast --out <topic>/resources/master_audio.wav`
3. **2D HyperFrames Composite & Mux:** Copy `templates/hyperframes/index.html` into `<topic>/resources/composite/`, place `eevee_plate.mp4` as `assets/plate.mp4` and `master_audio.wav` as `assets/master_audio.wav`, customize captions/HUD/CTAs, and export final MP4 via `node .agents/skills/vidgen-3d-audio-qa/scripts/render_video.mjs --project <topic>/resources/composite --out <topic>/contents/<final>.mp4` (or fast FFmpeg direct mux when no 2D overlays are needed).

### 6. Automated Visual & Audio QA Gate
- Run `python .agents/skills/vidgen-3d-audio-qa/scripts/qa_audit.py --video <final.mp4> --shots <shots.json> --out-dir <topic>/resources/qa` (add `--expect-silent` for silent previews).
- Inspect `qa_report.json`, `contact_sheet_1fps.png`, and `key_beats_grid.png` via `read_file`; clean scratch folders in `_workspace/temp/` once `"passed": true`.
