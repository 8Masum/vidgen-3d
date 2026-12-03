---
name: xray
description: >-
  Reverse engineer any video's visual, motion, typography, and audio craft from 3–7 reference
  videos (sweet spot: 5) into a portable, ready-to-render Style Pack (`STYLE_DNA.md`,
  `STORY_GRAMMAR.md`, `style_pack.json`, Blender `moods_generated.py`, HyperFrames
  `overlay_theme.ts`, `audio_profile.json`, `qa_thresholds.json`). Uses a two-brain
  workflow: deterministic Python/FFmpeg forensic measurement (`xray_scan.py`) + structured
  multimodal visual inspection + closed-loop look-dev calibration (`xray_compare.py`). Use
  whenever a user wants to copy, clone, extract, or reverse engineer another video's visual
  style and generate original videos in that style.
---

# X-Ray — Ground-Up Video Style Reverse Engineering

**X-Ray** turns **3–7 reference videos** (sweet spot: **5**) into a verified, reusable **Style Pack** that plugs directly into VidGen 3D (Blender 4.5 EEVEE + HyperFrames 2D compositor + Audio Engine + QA Gate) or a HyperFrames-only 2D pipeline—without guessing colors, pacing, outlines, or typography.

## Core Design Principles

1. **Two-Brain Extraction (Never Guess What You Can Measure):**
   - **Brain A (`xray_scan.py`)** measures ground-truth signal numbers across all input videos using Python (`numpy`, `scipy`, `pillow`) + `ffmpeg`/`ffprobe` (zero OpenCV / zero extra packages): luma curves (`p5/p50/p95`), shadow-vs-highlight chromatic split, multi-mood k-means palettes, effective animated FPS (detects 12/15 fps "on twos"), shot-cut rhythm, camera motion via 2D FFT phase correlation, subject-vs-world ink/edge density, per-shot grain variance, caption Y-band safe-zone heatmap, and EBU R128 loudness + SFX transient density.
   - **Brain B (Multimodal Visual Audit)** inspects the curated PNG sheets produced by Brain A (`cross_video_overview.png`, `mood_clusters_sheet.png`, `detail_crops_sheet.png`) using `read_file` against [`references/EXTRACTION_RUBRIC.md`](./references/EXTRACTION_RUBRIC.md) to capture semantic craft (medium, character proportions, rig mechanics, font personality, visual metaphors, hook grammar).
2. **Cross-Video Invariant Filtering:** Comparing ~5 videos separates **Hard Style Invariants** (consistent in ≥ 80% of videos) from **Mood Variants** (intentional act shifts) and **Topic Noise** (one-off props/jokes discarded automatically).
3. **Honest Engine Routing:** Never force a pure 2D motion-graphics style awkwardly into Blender 3D, and never promise photoreal live-action synthesis where none exists. Follow [`references/ENGINE_ROUTING_MATRIX.md`](./references/ENGINE_ROUTING_MATRIX.md).
4. **Originality & Git Hygiene Firewall:** Replicate **craft grammar** (lighting ratios, shadow chroma, outline weight, camera physics, typography, pacing)—**never** copy copyrighted characters, channel logos, watermarks, or scripts. Keep all user reference videos and extracted reference frames inside `<style-topic>/resources/refs/` (gitignored automatically by root `.gitignore`). See [`references/ORIGINALITY_FIREWALL.md`](./references/ORIGINALITY_FIREWALL.md).

---

## Tooling & References

| File | Purpose |
|---|---|
| [`scripts/xray_scan.py`](./scripts/xray_scan.py) | Multi-video forensic extractor → `forensics.json` + 3 inspection sheets |
| [`scripts/xray_build_pack.py`](./scripts/xray_build_pack.py) | Compiles `forensics.json` + `visual_audit.json` → complete drop-in Style Pack |
| [`scripts/xray_compare.py`](./scripts/xray_compare.py) | Closed-loop look-dev comparator (ref vs rendered still) → delta report + fix hints + side-by-side PNG |
| [`references/EXTRACTION_RUBRIC.md`](./references/EXTRACTION_RUBRIC.md) | 10-pillar visual & editorial craft checklist for Brain B |
| [`references/ENGINE_ROUTING_MATRIX.md`](./references/ENGINE_ROUTING_MATRIX.md) | Maps detected visual medium → Blender+HyperFrames, HyperFrames-2D, or Hybrid |
| [`references/ORIGINALITY_FIREWALL.md`](./references/ORIGINALITY_FIREWALL.md) | IP safety, watermark scrubbing, and clean original archetype synthesis |
| [`templates/visual_audit_template.json`](./templates/visual_audit_template.json) | Structured JSON template filled out by Brain B after viewing inspection sheets |

---

## The 7-Step X-Ray Workflow

### Step 1: Beginner Intake & Workspace Setup
1. Ask the user for:
   - **3–7 reference videos** (`.mp4`/`.mov`/`.webm`/`.mkv`, ideally **5** from the same channel/style) placed in `<style-name>/resources/refs/`.
   - **Style Pack name** (lowercase `kebab-case`, e.g., `clay-noir-explainer`).
   - **Keep vs. Original boundary** (what visual magic to keep vs. what character/mascot/brand colors to make uniquely theirs).
   - **Target output format** (match references by default, e.g., `9:16` or `16:9`, narrated vs. silent).
2. Create `<style-name>/resources/refs/`, `<style-name>/resources/xray/`, `<style-name>/resources/style-pack/`, and `<style-name>/contents/` per `AGENTS.md`.

### Step 2: Run Forensic Signal Scan (Brain A)
Run `xray_scan.py` on the reference folder:

```bash
python .agents/skills/xray/scripts/xray_scan.py \
  --inputs "<style-name>/resources/refs" \
  --out-dir "<style-name>/resources/xray" \
  --moods auto
```

Check `forensics.json` immediately:
- Inspect `cohesion.cohesion_score` (`0–100`) and `cohesion.warnings`. If `cohesion_score < 60`, tell the user which outlier video(s) clash visually and ask whether to drop them before continuing.
- Note `invariants.effective_fps`, `invariants.luma`, `invariants.shadow_highlight_split`, `invariants.ink_analysis`, `invariants.camera_kinetics`, `invariants.caption_band`, `invariants.audio`, and `mood_clusters`.

### Step 3: Conduct Multimodal Visual Audit (Brain B)
**Production-method check first (if the `rea-video` skill is installed):** before naming the medium, run rea-video on the 1–2 most representative references (`rea-video --lang en decompose <ref> -o <style-name>/resources/xray/rea/<n>`, then `rea-video summary .../breakdown.json`) and do its image review on low-confidence shots. Its per-shot verdict (live action / AI video / 3D render / 2D animation / code render / screen recording) is the starting point for `medium` and `engine_route`: pixel statistics alone can't tell an AI-generated or filmed plate from a native 3D render, and that choice decides the whole pipeline. Note it under `rea_video_verdict` in `visual_audit.json`; if you disagree with it after viewing the sheets, say why. Skip this when rea-video isn't installed.

Inspect **all three** generated visual sheets using `read_file`:
1. `<style-name>/resources/xray/visuals/cross_video_overview.png` — cross-video framing, shot cadence, consistency, recurring devices.
2. `<style-name>/resources/xray/visuals/mood_clusters_sheet.png` — lighting moods, sky gradients, shadow chroma, glow/fog, atmosphere.
3. `<style-name>/resources/xray/visuals/detail_crops_sheet.png` — 1:1 edge/outline thickness, surface shading/grain, character faces/rigging, exact caption font/stroke/box styling.

Using [`references/EXTRACTION_RUBRIC.md`](./references/EXTRACTION_RUBRIC.md) and [`templates/visual_audit_template.json`](./templates/visual_audit_template.json), write `<style-name>/resources/xray/visual_audit.json` capturing every semantic craft decision that pixels alone cannot name (medium classification, engine route, original character archetype redesign, font recommendation, expression/acting style, transition vocabulary, explainer metaphors, and hook structure).

### Step 4: Present the 1-Page Style Card & Engine Plan (User Sign-Off)
Before generating heavy scenes, present a concise **Style Card** summarizing:
- **Detected Medium & Recommended Pipeline** (per [`references/ENGINE_ROUTING_MATRIX.md`](./references/ENGINE_ROUTING_MATRIX.md) — be 100% honest about native vs. hybrid limits).
- **Extracted Visual DNA** (mood palettes with hex codes, outline split, luma contrast target, grain/DOF rules, camera pacing, caption styling).
- **Originality Swaps** (how characters/mascot/branding will be 100% original).
- Ask the user to confirm or tweak any accent colors/font/character preferences.

### Step 5: Compile the Portable Style Pack
Run `xray_build_pack.py` to merge Brain A (`forensics.json`) + Brain B (`visual_audit.json`) into drop-in code & docs:

```bash
python .agents/skills/xray/scripts/xray_build_pack.py \
  --forensics "<style-name>/resources/xray/forensics.json" \
  --audit "<style-name>/resources/xray/visual_audit.json" \
  --name "<style-name>" \
  --out-dir "<style-name>/resources/style-pack"
```

This generates:
- `style_pack.json` — canonical machine-readable Style DNA
- `STYLE_DNA.md` & `STORY_GRAMMAR.md` — empirical craft docs matching `vidgen-3d`
- `moods_generated.py` — drop-in Blender 4.5 EEVEE lighting moods module (`MOODS` + `apply_lighting_mood` + `configure_eevee_engine`)
- `overlay_theme.ts` — drop-in HyperFrames theme tokens (read by the composite's CSS/GSAP) for captions, HUD pills, and transitions
- `audio_profile.json` — mastering LUFS/LRA, SFX density, ducking, and punchline mute-gap config
- `qa_thresholds.json` — calibrated pass/fail bounds for automated QA

### Step 6: Closed-Loop Look-Dev Proof (Mandatory Before Full Video!)
Never render a full 60-second video blind. Prove the style match first:
1. Build a lightweight single-scene look-dev test (using `moods_generated.py` + `vidgen-3d-world`/`vidgen-3d-characters` for 3D styles, or HyperFrames still renders using `overlay_theme.ts` for 2D styles).
2. Render **2–3 hero stills** covering the primary mood, a secondary/climax mood, and a caption/overlay frame.
3. Run `xray_compare.py` against the extracted Style Pack (and optionally a specific local reference frame):

```bash
python .agents/skills/xray/scripts/xray_compare.py \
  --pack "<style-name>/resources/style-pack/style_pack.json" \
  --mood "<mood_id>" \
  --test "<style-name>/resources/lookdev_hero.png" \
  --ref "<style-name>/resources/xray/visuals/mood_0_rep.png" \
  --out-dir "<style-name>/resources/lookdev_check"
```

4. Inspect `lookdev_diff.json` and `lookdev_side_by_side.png` via `read_file`. Apply the printed tuning hints (exposure, shadow fill color/energy, outline thickness, saturation, grain, caption Y-anchor) and re-render until `passed: true` and the visual side-by-side looks convincingly matched.
5. *(Recommended)* Render one **5-second vertical slice** (1 camera move + 1 transition + 2 caption chunks + mixed audio) to verify easing, motion blur, and loudness before scaling up.

### Step 7: Produce Full Original Videos in the Cloned Style
Hand the verified `<style-name>/resources/style-pack/` directly into:
- **[`vidgen-3d`](../vidgen-3d/SKILL.md)** (importing `moods_generated.py` instead of default `moods.py`, applying `overlay_theme.ts` in the HyperFrames composite, and matching `audio_profile.json` + `qa_thresholds.json`) for 3D/2.5D styles, **or**
- **HyperFrames** (the [`hyperframes`](../hyperframes/SKILL.md) skill) directly with `overlay_theme.ts` + `audio_engine.py` + `qa_audit.py` for 2D motion-graphics / kinetic-typography styles.

Save final publishable exports ONLY under `<style-name>/contents/` and verify with `qa_audit.py`. Never commit raw reference videos or extracted reference frames to git.
