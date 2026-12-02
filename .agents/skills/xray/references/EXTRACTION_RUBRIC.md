# X-Ray — 10-Pillar Visual & Editorial Extraction Rubric (Brain B)

After running `xray_scan.py`, inspect the 3 generated sheets (`cross_video_overview.png`, `mood_clusters_sheet.png`, `detail_crops_sheet.png`) with `read_file` and fill out `visual_audit.json` using this rubric. **Never guess numbers already measured in `forensics.json`**—use `forensics.json` for quantitative truth and this rubric for semantic craft interpretation.

---

## Pillar 1: Medium & Pipeline Classification
Determine the dominant rendering medium visible across ≥ 4/5 videos:
- `stylized-3d-pbr` — 3D geometry with PBR materials (metal/roughness/normal), real cast shadows, HDRI reflections, optical DOF.
- `toon-3d` — 3D geometry with stepped 2–3 band cel shading (`Shader-to-RGB`) and/or Freestyle/Solidify ink.
- `isometric-2.5d` — Orthographic or layered parallax 2.5D dioramas/cutouts with cast drop shadows.
- `2d-motion-graphics` — Flat vector/shape animations, kinetic typography, UI cards, charts, SVG/Canvas illustrations.
- `mixed-collage` — Cutout photos, paper textures, newspaper highlights, markers, film overlays, parallax camera.
- `whiteboard-sketch` — Hand-drawn/stroke-revealed ink lines on white/paper/chalkboard surfaces.
- `live-action-hud` — Real camera footage or photoreal AI video layered with stylized color grade, captions, and HUD graphics.

Cross-check [`ENGINE_ROUTING_MATRIX.md`](./ENGINE_ROUTING_MATRIX.md) to set `engine_route` and `fidelity_expectation`.

---

## Pillar 2: Surface, Outline ("Ink") & Post-Processing
Inspect `detail_crops_sheet.png` (1:1 zoomed crops) alongside `forensics.json -> invariants.ink_analysis` and `grain`:
1. **World vs. Subject Ink Split:**
   - Are characters/hero subjects outlined while the background world is `0 px` outlineless (`subject-only`)?
   - Are hero props/cutaways selectively outlined (`selective-prop`)?
   - Is everything outlined (`full-ink`) or nothing outlined (`none`)?
   - Record approximate **ink hex** (warm espresso `#1A0A0F` vs pure black `#000000` vs colored contour) and visual weight (`thin` 1–2 px, `medium` 3–5 px, `bold` 6–10 px @1080w).
2. **Shading & Surface Materiality:**
   - Glossy specular PBR, matte clay/plastic, flat cel bands, textured paper/brush, or emissive neon?
3. **Post-Processing Signature:**
   - **Grain:** `none`, `flashback-only` (check `grain_ratio_max_min > 1.8` in `forensics.json`), `subtle-global`, or `heavy-boiling`.
   - **Bloom / Glow:** Present on lamps/sparks/neon/holograms? (`none` / `subtle` / `strong`).
   - **Vignette & Chromatic Aberration:** Noticeable corner darkening or RGB edge split?

---

## Pillar 3: Lighting & Multi-Mood Architecture
Inspect `mood_clusters_sheet.png` alongside `forensics.json -> mood_clusters`:
1. Verify each auto-clustered mood has a clear semantic name (e.g., `dayBright`, `goldenClimax`, `nightPractical`, `overcastAnalogy`, `darkBlueprint`).
2. Confirm **Shadow Chroma Character**:
   - Cool cerulean/slate blue shadows in daylight?
   - Violet/indigo shadows in sunset or torchlight?
   - Neutral/warm shadows?
3. Note **Practical Lights & Volumetrics**: Visible glowing lanterns, headlights, screens, god rays, volumetric cones, or atmospheric depth mist?
4. Note **Mood Switching Purpose**: Do lighting moods switch strictly on story acts/locations, or hold a single consistent studio look?

---

## Pillar 4: Depth, Lens & Composition
Inspect `cross_video_overview.png` + `forensics.json -> invariants.depth_dof`:
1. **Layer Count:** `1-layer-flat`, `2-layer-parallax`, or `3-layer-diorama` (blurred near-lens foreground + hero midground + distant skyline/horizon/sky).
2. **Lens & DOF Feel:** Shallow bokeh on close-ups/mediums (`f/2.8–4.0`), deep sharp focus (`f/8+`), or flat orthographic?
3. **Framing Habits:** Dominant framing ratios (wide establishing vs tight hero close-ups), hero eye-line height, center-locked vs rule-of-thirds, deliberate negative space left for captions/HUD.

---

## Pillar 5: Subject, Character & Visual-Metaphor Language
Inspect `detail_crops_sheet.png` + `cross_video_overview.png`:
1. **Character / Subject Archetype (Craft Rules Only — Never Copy IP!):**
   - Geometry style (3D spheres/capsules/tubes, flat vector icons, stylized figurines, hands/objects, or faceless UI/diagrams).
   - Proportions (head-to-body ratio, limb thickness), accessories (hats/glasses casting shadows?), 360° turning vs 2D front-facing.
   - Expression craft (painted/decal faces, eye style, blush/sweat comic markers, lip-sync vs snappy pose swaps).
   - **Original Replacement Concept:** Define a 100% original character/subject archetype for the user that obeys the exact same geometric & shading rules.
2. **Recurring Explainer Devices / Metaphors:**
   - List repeating visual storytelling devices seen across ≥ 2 videos (e.g., holographic X-ray cutaway, everyday domestic analogy, floating arrows/force diagrams, diegetic 3D signs/chalkboards, split-screen A/B, magnifying callout lens, animated map route, UI screenshot zoom).

---

## Pillar 6: Camera Choreography, Motion Physics & Transitions
Combine visual cues with `forensics.json -> invariants.pacing` and `camera_kinetics`:
1. **Camera Grammar Preset:**
   - `glider` — long continuous sweeps/cranes, low cut count (`< 10 cuts/min`).
   - `whip-hybrid` — connected diorama worlds joined by kinetic whip-pans + occasional montage cuts (`10–25 cuts/min`).
   - `fast-cut` — rapid impact cuts (`25+ cuts/min`), frequent hook resets in `0–5 s`.
   - `2d-kinetic-rig` — virtual camera zooms, pans, and 3D card tilts over 2D layers.
2. **Hold Behavior:** Continuous creeping push-in (`0.15–0.4%/f`), handheld bob, or dead-still holds?
3. **Animation Physics:** Smooth Bezier curves, snappy spring overshoot (`1.12 → 1.00`), squash-and-stretch, or stepped "on twos" (`12–15 fps` confirmed by `effective_fps`).
4. **Transition Vocabulary:** Identify exact transitions used (hard cut, whip-pan blur, white/color flash, fog/object wipe, iris/aperture mask, zoom match-cut, paper rip, slide/push, cross-dissolve).

---

## Pillar 7: 2D Typography, Captions & HUD System
Inspect `detail_crops_sheet.png` (caption crop strip) + `forensics.json -> invariants.caption_band`:
1. **Captions Enabled?** If yes:
   - Exact placement (`y_percent` from `forensics.json`, alignment).
   - Chunking (`1-3 words`, `4-6 words`, or `full-line`), casing (`sentence`, `title`, `upper`), punctuation kept?
   - **Font Style & Closest Free/Open Font:** e.g., rounded geometric bold (`Fredoka` / `Nunito Black`), punchy geometric sans (`Montserrat ExtraBold` / `Poppins Black`), condensed impact (`Anton` / `Oswald Bold`), editorial serif (`Playfair Display`), monospace (`JetBrains Mono`).
   - **Styling:** Fill hex, stroke width (`px` @1080w) & stroke hex, drop shadow, background pill/box (`none` vs rounded box hex), active-word highlight color (`none` vs karaoke highlight hex).
   - **Entrance Animation:** `pop-overshoot` (2–4 frame scale bounce), `hard-cut`, `slide-up`, `karaoke-fill`, or `fade`.
2. **Non-Caption HUD Elements:** Status pills, top progress bar/mini-map, stat counters, annotation callouts, end-card CTA layout.

---

## Pillar 8: Story & Retention Grammar
Cross-reference `cross_video_overview.png` timestamps + shot durations:
- **Hook Pattern (`0–3 s`):** Visual pattern interrupt, contrast reveal, bold question/claim, or immediate motion.
- **Visual Reset Interval:** Average seconds between major visual changes (cuts, prop pops, mood shifts, overlays).
- **Act Cadence:** Typical narrative arc (Hook → Setup → Escalation/Analogy → Proof/Climax → Payoff/Loop).

---

## Pillar 9: Audio & Soundscape Profile
Review `forensics.json -> invariants.audio`:
- Confirm loudness tier (`broadcast` around `-14 LUFS` vs `mobile-hot` around `-11 LUFS` vs `quiet/ambient`).
- Confirm SFX density tier (`sparse < 0.8 hits/s`, `moderate 0.8–2.0 hits/s`, `dense > 2.0 hits/s`).
- Confirm whether pre-punchline silence/mute windows (`0.2–0.5 s`) and continuous ambience beds are characteristic of the style.

---

## Pillar 10: Originality & Quality Guardrails
Record explicit **Do-Not-Copy** items detected in the references (watermarks, channel handles, trademarked mascots, copyrighted music cues) and explicit **Must-Keep Invariants** that define the visual soul of the style.
