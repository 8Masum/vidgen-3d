# VidGen 3D

**Stylized 3D vertical animated short production studio (`9:16`, `30 fps`)** powered by **Blender 4.5 LTS EEVEE Next**, **X-Ray multi-video style reverse engineering**, **CC0 3D asset kits & Poly Haven HDRIs**, **HyperFrames 2D compositing**, a **4-layer procedural soundscape engine**, and **automated visual & loudness QA**.

<p align="center">
  <a href="https://www.blender.org/download/lts/4-5/"><img src="https://img.shields.io/badge/Blender-4.5%20LTS%20EEVEE-F5792A?style=flat-square&logo=blender&logoColor=white" alt="Blender 4.5 LTS" /></a>
  <a href="https://github.com/heygen-com/hyperframes"><img src="https://img.shields.io/badge/HyperFrames-HTML%20%2B%20GSAP-7C3AED?style=flat-square" alt="HyperFrames" /></a>
  <a href="https://www.python.org/downloads/"><img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.11+" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <img src="docs/assets/eevee-lookdev-preview.png" alt="VidGen 3D Look-Dev Preview" width="320" />
</p>

<p align="center">
  <em>Original Blender 4.5 EEVEE Next look-dev render (<a href="docs/assets/eevee-lookdev-preview.png">full-resolution PNG</a>): <code>peach-tube</code> &amp; <code>ivory-stick</code> Solidify-outlined 3D characters, shadow-casting hats, 512&times;512 PIL face decals, Fresnel cyan holographic X-ray shader, Poly Haven PBR cobblestone &amp; 1K HDRI sky, KenneyNL <code>.glb</code> city props, and optical DOF.</em>
</p>

---

## What Makes VidGen 3D Stand Out

- **Solidify-Outlined 3D Characters & 18 Face Expressions** — Sculpted 3D rigs (`peach-tube` and `ivory-stick` tiers) wrapped in Blender's native flipped-normal `SOLIDIFY` outline modifier, shadow-casting 3D hats (`straw`, `tophat`, `cap`), `512×512` transparent PIL expression decals (**18 expressions** with freckles, blush, glasses, goggles, mustache, and sweat-drop options), hand-mounted props, and Bezier squash-and-stretch acting curves.
- **Detailed Multi-Layer 3D Worlds (0 px World Ink)** — Strict world-vs-character separation: outlineless stylized PBR sets built across **3 mandatory spatial depth layers** (near-lens bokeh foreground, sculpted CC0 `.glb`/`.gltf` midground with diegetic signs and vehicles, and distant sculpted hills + Poly Haven 1K HDRI sky + EEVEE volumetric depth fog) across **9 measured multi-mood lighting palettes** with cool chromatic shadows (`AgX - Punchy`).
- **Optical VFX & Dynamic Camera Craft** — Trackable vertical camera rigs with optical Depth of Field (`f/2.8–4.0`), continuous gliding holds, real shutter motion blur on kinetic whip-pans, **Shader-Node holographic cyan Fresnel X-ray** explainers with AgX Fog Glow bloom, and volumetric sun/searchlight cones.
- **HyperFrames Instant-Edit 2D Overlays** — Plain HTML/CSS/GSAP composite (`templates/hyperframes/index.html`) layering the EEVEE plate with bold pop captions (`y = 68.5–71.5%` vertical-video safe zone), a dark-glass status pill, a top-safe HUD / progress mini-map, GSAP transitions you add per project, and an optional end-card CTA—letting you iterate on copy and timing in seconds with **zero 3D re-rendering**.
- **4-Layer Acoustic Soundscapes ("Soundings")** — Pure-Python (`numpy` + `scipy` + `ffmpeg`) procedural sound engine layering (1) high-passed **voiceover**, (2) **6 stereo environmental ambience beds** (`city_street`, `tropical_beach`, `cafe_crowd`, `nature_day`, `night_crickets`, `rain_ambience`), (3) **16 frame-locked deterministic Foley SFX**, and (4) VO-ducked **adaptive multi-act underscore** (`pizzicato`, `tension`, `hologram`, `triumph`) with `0.3 s` pre-punchline mute windows—mastered via two-pass EBU R128 `loudnorm` to **`-14.0 LUFS`** (`broadcast`) or **`-11.0 LUFS`** (`mobile-hot`).
- **Automated Visual & Loudness QA Gate** — Post-render `qa_audit.py` verifies `9:16` resolution, `30 fps`, EBU R128 loudness (`LUFS` / `LRA` / true peak), black/white/frozen frames, `p5/p95` tonal contrast, and lower-third caption safe-zone compliance, generating `qa_report.json`, `contact_sheet_1fps.png`, and `key_beats_grid.png`.
- **X-Ray Style Reverse-Engineering Skill** — Drop **3–7 reference videos** (sweet spot: **5**) and run [`xray`](.agents/skills/xray/SKILL.md) to forensically extract luma/shadow-hue curves, multi-mood palettes, outline/ink splits, effective animated FPS, camera kinetics, caption bands, and audio profiles into a drop-in **Style Pack** (`STYLE_DNA.md`, Blender `moods_generated.py`, HyperFrames `overlay_theme.ts`, `qa_thresholds.json`) verified via closed-loop look-dev comparison (`xray_compare.py`).

---

## Production Pipeline

```mermaid
flowchart LR
    X["Optional: X-Ray<br/>(3–7 Ref Videos -> Style Pack:<br/>moods_generated.py + overlay_theme.ts)"] -.-> B
    X -.-> D
    A["Script & Beat Sheet<br/>(SCRIPT.md + cues.json)"] --> B["Blender 4.5 EEVEE<br/>(3-Layer PBR World +<br/>Solidify Characters + VFX)"]
    A --> C["4-Layer Audio Engine<br/>(VO + Ambience + 16 Foley +<br/>Underscore -> -14 LUFS)"]
    B --> D["HyperFrames 2D HUD / Composite<br/>(Pop Captions, Glass Pills,<br/>Transitions + Audio Mux)"]
    C --> D
    D --> E["Automated QA Audit<br/>(LUFS, Safe Zones, Luma,<br/>1fps Contact Sheet)"]
```

---

## 6-Skill Architecture

VidGen 3D is organized as a modular 6-skill AI-agent & CLI production suite under `.agents/skills/`:

| Skill | Responsibility | Core Tooling & Templates |
|---|---|---|
| [`vidgen-3d`](.agents/skills/vidgen-3d/SKILL.md) | Master production orchestrator & 6-step workflow | `SCRIPT_TEMPLATE.md`, `STYLE_DNA.md`, `STORY_GRAMMAR.md`, quality guardrails |
| [`vidgen-3d-world`](.agents/skills/vidgen-3d-world/SKILL.md) | 3-layer PBR worlds, CC0 `.glb` kits, HDRIs & 9 lighting moods | `moods.py`, `asset_loader.py`, `world_builder.py`, `LIGHTING_PALETTES.md` |
| [`vidgen-3d-characters`](.agents/skills/vidgen-3d-characters/SKILL.md) | Solidify-outlined 3D characters, 3D hats & 18 PIL face decals | `character_builder.py`, `face_decals.py`, `RIG_AND_EXPRESSIONS.md` |
| [`vidgen-3d-cinema`](.agents/skills/vidgen-3d-cinema/SKILL.md) | Camera glides/whip-pans, X-ray shaders & HyperFrames 2D overlays | `cinema_vfx.py`, `templates/hyperframes/index.html` |
| [`vidgen-3d-audio-qa`](.agents/skills/vidgen-3d-audio-qa/SKILL.md) | 4-layer soundscapes, headless EEVEE/HyperFrames render & QA audit | `render_blender.py`, `audio_engine.py`, `render_video.mjs`, `render_stills.mjs`, `qa_audit.py` |
| [`xray`](.agents/skills/xray/SKILL.md) | Reverse engineer any video style from 3–7 references into a portable Style Pack | `xray_scan.py`, `xray_build_pack.py`, `xray_compare.py`, `EXTRACTION_RUBRIC.md` |

---

## Repository Structure

```text
vidgen-3d/
├── .agents/
│   └── skills/
│       ├── vidgen-3d/             # Master orchestrator, style DNA & starter templates
│       ├── vidgen-3d-world/       # Blender EEVEE world builder, asset loader & 9 moods
│       ├── vidgen-3d-characters/  # Solidify-outlined 3D character rigs & 18 face decals
│       ├── vidgen-3d-cinema/      # Camera DOF/VFX & HyperFrames 2D compositor template
│       ├── vidgen-3d-audio-qa/    # Soundscape engine, headless renderers & QA auditor
│       └── xray/                  # Multi-video style reverse-engineering & look-dev calibration
├── _workspace/
│   ├── assets/                    # Populated locally by fetch_cc0_assets.py (gitignored)
│   ├── downloads/                 # Optional portable Blender 4.5 LTS location (gitignored)
│   ├── scripts/
│   │   ├── fetch_cc0_assets.py    # Downloads CC0 Poly Haven HDRIs/PBR/props & Kenney kits
│   │   ├── requirements.txt       # Python deps (numpy, scipy, pillow)
│   │   ├── setup.ps1              # Optional Windows PowerShell bootstrap & env checker
│   │   └── setup.sh               # Optional macOS/Linux Bash bootstrap & env checker
│   └── temp/                      # Ephemeral render/scratch cache (gitignored)
├── docs/
│   └── assets/
│       └── eevee-lookdev-preview.png
├── AGENTS.md                      # Workspace organization & per-topic workflow rules
├── LICENSE                        # MIT License
├── README.md                      # Project overview (this file)
└── SETUP.md                       # Complete installation, setup & troubleshooting guide
```

> Each video project you produce lives in its own lowercase `kebab-case` topic directory (`<topic-name>/resources/` for scripts, voiceovers, plates, and QA reports; `<topic-name>/contents/` for final publish-ready exports only). See [`AGENTS.md`](AGENTS.md).

---

## Quick Start

Full hardware requirements, download links, manual steps, and Windows troubleshooting are documented in **[`SETUP.md`](SETUP.md)**.

### 1. Clone & Check Your Environment

```bash
git clone https://github.com/8Masum/vidgen-3d.git
cd vidgen-3d
```

Run the optional environment checker / bootstrapper:

**Windows (PowerShell):**
```powershell
# Check prerequisites without modifying anything
powershell -ExecutionPolicy Bypass -File _workspace/scripts/setup.ps1 -CheckOnly

# Install Python deps, check the HyperFrames compositor, and fetch CC0 3D assets
powershell -ExecutionPolicy Bypass -File _workspace/scripts/setup.ps1
```

**macOS / Linux (Bash):**
```bash
# Check prerequisites without modifying anything
bash _workspace/scripts/setup.sh --check-only

# Install Python deps, check the HyperFrames compositor, and fetch CC0 3D assets
bash _workspace/scripts/setup.sh
```

> **Note:** Make sure **Blender 4.5 LTS**, **Python 3.11+**, **Node.js 20+**, **FFmpeg**, and the [`hyperframes`](https://github.com/heygen-com/hyperframes) agent skill (it provides the 2D compositor CLI) are installed first—see [`SETUP.md`](SETUP.md) for direct download links and the manual step-by-step path.

### 2. Verify CLI Tooling

```bash
python .agents/skills/vidgen-3d-audio-qa/scripts/render_blender.py --help
python .agents/skills/vidgen-3d-audio-qa/scripts/audio_engine.py --help
python .agents/skills/vidgen-3d-audio-qa/scripts/qa_audit.py --help
python .agents/skills/xray/scripts/xray_scan.py --help
python .agents/skills/xray/scripts/xray_build_pack.py --help
python .agents/skills/xray/scripts/xray_compare.py --help
node .agents/skills/vidgen-3d-audio-qa/scripts/render_video.mjs --help
```

### 3. Reverse Engineer Any Style With X-Ray (Optional)

Drop 3–7 reference videos (sweet spot: **5**) into `<style-name>/resources/refs/` (automatically gitignored) and follow [`.agents/skills/xray/SKILL.md`](.agents/skills/xray/SKILL.md):
1. Run `xray_scan.py --inputs <style-name>/resources/refs --out-dir <style-name>/resources/xray` to measure palettes, moods, ink split, motion kinetics, caption Y-band, and loudness.
2. Inspect the 3 visual sheets (`cross_video_overview.png`, `mood_clusters_sheet.png`, `detail_crops_sheet.png`) and compile a portable **Style Pack** via `xray_build_pack.py`.
3. Calibrate your first test still side-by-side via `xray_compare.py` before rendering full shorts.

### 4. Build Your First Short

Follow the 6-step pipeline in [`.agents/skills/vidgen-3d/SKILL.md`](.agents/skills/vidgen-3d/SKILL.md):
1. Create `<topic-name>/resources/` and `<topic-name>/contents/`.
2. Draft `SCRIPT.md` and `cues.json` (voiceover, ambience bed, Foley cues, underscore acts).
3. Assemble your 3-layer Blender scene script (`scene_build.py`) using `moods`, `asset_loader`, `world_builder`, `character_builder`, and `cinema_vfx`.
4. Render fast single-frame look-dev stills (`render_blender.py --frame 15`) before rendering the full EEVEE plate.
5. Synthesize the mastered soundscape (`audio_engine.py`), composite 2D captions/HUD in HyperFrames (`render_video.mjs`), and gate the export with `qa_audit.py`.

---

## Excluded Heavy Dependencies

> [!NOTE]
> To keep this repository lightweight, fast to clone, and 100% original source code, heavy binaries, third-party packages, fetched assets, and media exports are **intentionally excluded** via `.gitignore`:
>
> - **Blender 4.5 LTS** (`_workspace/downloads/blender/`, ~350+ MB portable runtime)
> - **HyperFrames CLI** — comes from the `hyperframes` agent skill installed in your user skills folder (`~/.agents/skills`, `~/.claude/skills` or `~/.gemini/config/skills`), not vendored here
> - **Downloaded CC0 3D asset kits, 1K HDRIs & PBR textures** (`_workspace/assets/` — 6 HDRIs, 6 PBR sets, 51 `.glb`/`.gltf` models)
> - **Rendered videos, mastered audio, temporary frame caches & personal topic projects** (`*.mp4`, `*.wav`, `_workspace/temp/`, `<topic-name>/`)
>
> Everything needed to restore a working local studio is automated via [`_workspace/scripts/setup.ps1`](_workspace/scripts/setup.ps1) / [`_workspace/scripts/setup.sh`](_workspace/scripts/setup.sh) and documented step-by-step in **[`SETUP.md`](SETUP.md)**—setup takes just a few minutes on a standard internet connection.

---

## Credits & Licenses

- **Repository Code, Templates, Skills & Documentation:** [MIT License](LICENSE) — Copyright © 2026 Masum Khan.
- **CC0 3D Models, 1K HDRIs & PBR Textures (downloaded via [`fetch_cc0_assets.py`](_workspace/scripts/fetch_cc0_assets.py)):**
  - **[Poly Haven](https://polyhaven.com/)** — 1K HDRI skies, PBR material texture maps, and lightweight `.gltf` props — [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/).
  - **[KenneyNL](https://kenney.nl/)** — Official 3D Starter Kits (`Starter-Kit-City-Builder`, `Starter-Kit-Racing`, `Starter-Kit-3D-Platformer`) — [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/).
- **Core Open-Source Stack:** [Blender 4.5 LTS](https://www.blender.org/), [HyperFrames](https://github.com/heygen-com/hyperframes), [FFmpeg](https://ffmpeg.org/), [NumPy](https://numpy.org/), [SciPy](https://scipy.org/), and [Pillow](https://python-pillow.org/).
